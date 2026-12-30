import { LoaderCircle, Play, Plus, Square, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useDebounceCallback, useEventCallback } from "usehooks-ts";
import type { SpeechSettingsDocument, SpeechSettingsDraft } from "../../shared/types";
import {
  getSpeechSettings,
  getSpeechVoiceSample,
  getSpeechVoices,
  patchSpeechSettings,
  SpeechSettingsConflictError,
} from "../api";
import { useAuth } from "../lib/auth-provider";
import { refreshSpeechSettings } from "../speech-settings";
import {
  areSpeechSettingsDraftsEqual,
  createSerializedLatestSaveQueue,
  isStaleSpeechSettingsSave,
  type SpeechSettingsValidationError,
  shouldAdoptSpeechSettingsRefresh,
  speechSettingsDraftFromForm,
  speechSettingsDraftSignature,
  speechSettingsRevisionForSave,
} from "../speech-settings-form";
import { useStore } from "../store";
import { Button } from "./ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/tabs";

interface VoiceRow {
  key: string;
  voice: string;
}

interface LexiconRow {
  term: string;
  pronunciation: string;
}

interface FormValues {
  speakingRate: number;
  chatDuringDialogue: SpeechSettingsDraft["chatDuringDialogue"];
  voiceOverrides: VoiceRow[];
  lexicon: LexiconRow[];
}

function formValuesFromDocument(settings: SpeechSettingsDocument): FormValues {
  return {
    speakingRate: settings.speakingRate,
    chatDuringDialogue: settings.chatDuringDialogue ?? "finish-current",
    voiceOverrides: Object.entries(settings.voiceOverrides).map(([key, voice]) => ({ key, voice })),
    lexicon: settings.lexicon.map(({ term, pronunciation }) => ({ term, pronunciation })),
  };
}

export function SpeechSettingsEditor({ active = true }: { active?: boolean }) {
  const { user, policiesAccepted } = useAuth();
  return (
    <SpeechSettingsAccountEditor
      key={user?.id ?? ""}
      accountId={user?.id ?? ""}
      policiesAccepted={policiesAccepted === true}
      active={active}
    />
  );
}

function SpeechSettingsAccountEditor({
  accountId,
  policiesAccepted,
  active,
}: {
  accountId: string;
  policiesAccepted: boolean;
  active: boolean;
}) {
  const { t } = useTranslation();
  const accountSettings = useStore((state) =>
    state.speechSettingsAccountId === accountId ? state.speechSettings : null,
  );
  const loaded = useStore((state) => state.speechSettingsLoadedAccountId === accountId);
  const loadError = useStore((state) => state.speechSettingsLoadErrorAccountId === accountId);
  const baselineRef = useRef<SpeechSettingsDocument | null>(null);
  const aliveRef = useRef(true);
  const operationRef = useRef(0);
  const voiceRequestRef = useRef(0);
  const settingsLoadRequestRef = useRef(0);
  const saveQueueRef = useRef(
    createSerializedLatestSaveQueue<{
      accountId: string;
      draft: SpeechSettingsDraft;
      signature: string;
    }>((snapshot) => `${snapshot.accountId}:${snapshot.signature}`),
  );
  const failedDraftRef = useRef<string | null>(null);
  const [baseline, setBaseline] = useState<SpeechSettingsDocument | null>(null);
  const [conflict, setConflict] = useState<SpeechSettingsDocument | null>(null);
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const [validationError, setValidationError] = useState<SpeechSettingsValidationError | null>(
    null,
  );
  const [voices, setVoices] = useState<string[]>([]);
  const [voicesError, setVoicesError] = useState(false);
  const [voicesLoaded, setVoicesLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState("general");
  const [previewingVoiceRow, setPreviewingVoiceRow] = useState<number | null>(null);
  const [loadingPreviewRow, setLoadingPreviewRow] = useState<number | null>(null);
  const [previewErrorRow, setPreviewErrorRow] = useState<number | null>(null);
  const previewRequestRef = useRef<AbortController | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const validationCatalog = voicesLoaded
    ? voicesError
      ? Object.values(baseline?.voiceOverrides ?? {})
      : voices
    : undefined;

  const form = useForm<FormValues>({
    defaultValues: {
      speakingRate: 1.25,
      chatDuringDialogue: "finish-current",
      voiceOverrides: [],
      lexicon: [],
    },
  });
  const voiceRows = useFieldArray({ control: form.control, name: "voiceOverrides" });
  const lexiconRows = useFieldArray({ control: form.control, name: "lexicon" });
  const values = form.watch();
  const converted = useMemo(
    () => speechSettingsDraftFromForm(values, validationCatalog),
    [values, validationCatalog],
  );
  const currentDraftRef = useRef(converted.draft);
  currentDraftRef.current = converted.draft;
  const draftSignature = speechSettingsDraftSignature(converted.draft);
  const dirty = !shouldAdoptSpeechSettingsRefresh(converted.draft, baseline);
  const stopVoicePreview = useEventCallback(() => {
    previewRequestRef.current?.abort();
    previewRequestRef.current = null;
    previewAudioRef.current?.pause();
    previewAudioRef.current = null;
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = null;
    setPreviewingVoiceRow(null);
    setLoadingPreviewRow(null);
  });
  const playVoicePreview = useEventCallback(async (row: number, voice: string) => {
    if (!active || !accountId || !policiesAccepted || !voice) return;
    if (previewRequestRef.current && previewingVoiceRow === row) {
      stopVoicePreview();
      return;
    }

    stopVoicePreview();
    setPreviewErrorRow(null);
    const controller = new AbortController();
    previewRequestRef.current = controller;
    setPreviewingVoiceRow(row);
    setLoadingPreviewRow(row);

    try {
      const sample = await getSpeechVoiceSample(voice, accountId, controller.signal);
      if (controller.signal.aborted || previewRequestRef.current !== controller) return;

      const url = URL.createObjectURL(sample);
      previewUrlRef.current = url;
      const audio = new Audio(url);
      previewAudioRef.current = audio;
      const finish = (failed = false) => {
        if (previewAudioRef.current !== audio) return;
        previewAudioRef.current = null;
        previewRequestRef.current = null;
        if (previewUrlRef.current === url) previewUrlRef.current = null;
        URL.revokeObjectURL(url);
        setPreviewingVoiceRow(null);
        setLoadingPreviewRow(null);
        if (failed) setPreviewErrorRow(row);
      };
      audio.addEventListener("ended", () => finish(), { once: true });
      audio.addEventListener("error", () => finish(true), { once: true });
      const playback = audio.play();
      setLoadingPreviewRow(null);
      await playback;
    } catch {
      if (previewRequestRef.current === controller && !controller.signal.aborted) {
        stopVoicePreview();
        setPreviewErrorRow(row);
      }
    }
  });
  const latestAutosaveRef = useRef({
    accountId,
    signature: draftSignature,
    valid: converted.draft !== null,
    dirty,
    permitted: policiesAccepted && loaded && voicesLoaded,
    blocked: conflict !== null,
  });
  latestAutosaveRef.current = {
    accountId,
    signature: draftSignature,
    valid: converted.draft !== null,
    dirty,
    permitted: policiesAccepted && loaded && voicesLoaded,
    blocked: conflict !== null,
  };

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      operationRef.current += 1;
    };
  }, []);

  useEffect(() => {
    if (!active) stopVoicePreview();
  }, [active, stopVoicePreview]);

  useEffect(
    () => () => {
      previewRequestRef.current?.abort();
      previewAudioRef.current?.pause();
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    },
    [],
  );

  // Only a new server revision may replace a pristine draft. Dirty drafts keep their CAS
  // revision so the server reports a conflict instead of silently accepting an overwrite.
  useEffect(() => {
    if (!accountSettings) return;
    const pristine = shouldAdoptSpeechSettingsRefresh(
      currentDraftRef.current,
      baselineRef.current,
      accountSettings,
    );
    if (!pristine) return;
    baselineRef.current = accountSettings;
    setBaseline(accountSettings);
    form.reset(formValuesFromDocument(accountSettings));
  }, [accountSettings, form]);

  useEffect(() => {
    if (!accountId || !policiesAccepted) return;
    const request = ++voiceRequestRef.current;
    setVoicesLoaded(false);
    setVoicesError(false);
    void getSpeechVoices(accountId)
      .then((items) => {
        if (
          request === voiceRequestRef.current &&
          useStore.getState().speechSettingsAccountId === accountId
        ) {
          setVoices([...new Set(items)]);
          setVoicesError(false);
          setVoicesLoaded(true);
        }
      })
      .catch(() => {
        if (request === voiceRequestRef.current) {
          setVoicesError(true);
          setVoicesLoaded(true);
        }
      });
    return () => {
      voiceRequestRef.current += 1;
    };
  }, [accountId, policiesAccepted]);

  const retryVoices = async () => {
    if (!accountId || !policiesAccepted) return;
    const request = ++voiceRequestRef.current;
    setVoicesLoaded(false);
    setVoicesError(false);
    try {
      const items = await getSpeechVoices(accountId);
      if (
        request === voiceRequestRef.current &&
        useStore.getState().speechSettingsAccountId === accountId
      ) {
        setVoices([...new Set(items)]);
        setVoicesLoaded(true);
      }
    } catch {
      if (request === voiceRequestRef.current) {
        setVoicesError(true);
        setVoicesLoaded(true);
      }
    }
  };

  const retrySettingsLoad = async () => {
    if (!accountId || !policiesAccepted) return;
    const request = ++settingsLoadRequestRef.current;
    useStore.getState().setSpeechSettingsLoadError(null);
    try {
      const settings = await refreshSpeechSettings(
        accountId,
        () =>
          request === settingsLoadRequestRef.current &&
          useStore.getState().speechSettingsAccountId === accountId,
      );
      if (
        request === settingsLoadRequestRef.current &&
        useStore.getState().speechSettingsAccountId === accountId
      ) {
        useStore.getState().setSpeechSettings(accountId, settings);
        useStore.getState().markSpeechSettingsLoaded(accountId);
      }
    } catch {
      if (request === settingsLoadRequestRef.current) {
        useStore.getState().setSpeechSettingsLoadError(accountId);
      }
    }
  };

  const isCurrentOperation = (operation: number) =>
    aliveRef.current &&
    operationRef.current === operation &&
    useStore.getState().speechSettingsAccountId === accountId;

  const save = async (
    requestedRevision?: number | null,
    reviewedRetry = false,
    requestedDraft: SpeechSettingsDraft | null = converted.draft,
  ): Promise<boolean> => {
    const revision =
      requestedRevision === undefined
        ? speechSettingsRevisionForSave(baselineRef.current, conflict, reviewedRetry)
        : requestedRevision;
    if (
      !accountId ||
      !policiesAccepted ||
      !loaded ||
      !voicesLoaded ||
      !requestedDraft ||
      (conflict !== null && !reviewedRetry)
    ) {
      return false;
    }
    setValidationError(null);
    setStatus(t("speechSettings.savingStatus"));
    const operation = ++operationRef.current;
    const draft = requestedDraft;
    const draftSignature = speechSettingsDraftSignature(draft) ?? "";
    setSaving(true);
    try {
      const saved = await patchSpeechSettings(draft, revision, accountId);
      if (!isCurrentOperation(operation)) return false;
      const currentSettings = useStore.getState().speechSettings;
      if (
        useStore.getState().speechSettingsAccountId === accountId &&
        isStaleSpeechSettingsSave(saved.revision, currentSettings?.revision)
      ) {
        // A focus refresh already observed a later write; don't roll the editor back.
        failedDraftRef.current = draftSignature;
        setStatus(t("speechSettings.unsavedStatus"));
        return false;
      }
      useStore.getState().setSpeechSettings(accountId, saved);
      baselineRef.current = saved;
      setBaseline(saved);
      setConflict(null);
      failedDraftRef.current = null;
      setStatus(
        areSpeechSettingsDraftsEqual(currentDraftRef.current, draft)
          ? t("speechSettings.savedStatus")
          : t("speechSettings.unsavedStatus"),
      );
      return true;
    } catch (error) {
      if (!isCurrentOperation(operation)) return false;
      if (error instanceof SpeechSettingsConflictError) {
        try {
          const latest = await getSpeechSettings(accountId);
          if (!isCurrentOperation(operation)) return false;
          const currentSettings = useStore.getState().speechSettings;
          const currentRevision =
            useStore.getState().speechSettingsAccountId === accountId
              ? currentSettings?.revision
              : undefined;
          const winning =
            currentRevision !== null &&
            currentRevision !== undefined &&
            (latest.revision === null || currentRevision > latest.revision)
              ? (currentSettings ?? latest)
              : latest;
          useStore.getState().setSpeechSettings(accountId, winning);
          setConflict(winning);
          setStatus(t("speechSettings.conflict"));
        } catch {
          if (isCurrentOperation(operation)) {
            failedDraftRef.current = draftSignature;
            setStatus(t("speechSettings.conflictRefreshFailed"));
          }
        }
      } else {
        failedDraftRef.current = draftSignature;
        setStatus(t("speechSettings.saveFailed"));
      }
      return false;
    } finally {
      if (isCurrentOperation(operation)) {
        setSaving(false);
      }
    }
  };

  const isCurrentAutosave = useEventCallback(
    (snapshot: { accountId: string; signature: string }) => {
      const latest = latestAutosaveRef.current;
      return (
        snapshot.accountId === accountId &&
        latest.accountId === accountId &&
        latest.signature === snapshot.signature &&
        latest.valid &&
        latest.dirty &&
        latest.permitted &&
        !latest.blocked &&
        useStore.getState().speechSettingsAccountId === accountId
      );
    },
  );

  const retrySave = form.handleSubmit(() => {
    const result = speechSettingsDraftFromForm(form.getValues(), validationCatalog);
    if (!result.draft) {
      setValidationError(result.error);
      setActiveTab(
        result.error === "rate"
          ? "general"
          : ["voiceKey", "duplicateVoiceKey", "voice", "unknownVoice"].includes(result.error)
            ? "voices"
            : "lexicon",
      );
      return;
    }
    const signature = speechSettingsDraftSignature(result.draft);
    if (!signature) return;
    const snapshot = { accountId, draft: result.draft, signature };
    saveQueueRef.current.enqueue(
      snapshot,
      (current) => save(undefined, false, current.draft),
      isCurrentAutosave,
    );
  });

  const dispatchAutosave = useEventCallback(
    (snapshot: { accountId: string; draft: SpeechSettingsDraft }) => {
      if (snapshot.accountId !== accountId) return;
      const signature = speechSettingsDraftSignature(snapshot.draft);
      if (!signature) return;
      const queuedSnapshot = { ...snapshot, signature };
      saveQueueRef.current.enqueue(
        queuedSnapshot,
        (current) => save(undefined, false, current.draft),
        isCurrentAutosave,
      );
    },
  );
  const debouncedSave = useDebounceCallback(dispatchAutosave, 650);

  useEffect(() => {
    if (!accountId || !policiesAccepted || !loaded || !voicesLoaded || !baseline || conflict) {
      debouncedSave.cancel();
      return;
    }
    if (!dirty) {
      debouncedSave.cancel();
      return;
    }
    if (draftSignature === null) {
      debouncedSave.cancel();
      setValidationError(converted.error);
      setStatus(t("speechSettings.unsavedStatus"));
      return;
    }
    setValidationError(null);
    if (draftSignature === failedDraftRef.current) {
      debouncedSave.cancel();
      return;
    }
    setStatus(t("speechSettings.unsavedStatus"));
    const draft = currentDraftRef.current;
    if (draft) debouncedSave({ accountId, draft });
  }, [
    accountId,
    baseline,
    conflict,
    converted.error,
    debouncedSave,
    dirty,
    draftSignature,
    loaded,
    policiesAccepted,
    t,
    voicesLoaded,
  ]);

  useEffect(
    () => () => {
      debouncedSave.cancel();
      saveQueueRef.current.cancel();
    },
    [debouncedSave],
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6 animate-fade-in-up motion-reduce:animate-none">
      <header>
        <h1 className="font-display text-2xl font-bold text-foreground">
          {t("speechSettings.title")}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">{t("speechSettings.description")}</p>
      </header>

      {!loaded && !loadError && (
        <p role="status" className="text-sm text-muted-foreground">
          {t("speechSettings.loading")}
        </p>
      )}
      {loadError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/30 p-3 text-sm"
        >
          <span>{t("speechSettings.loadFailed")}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!policiesAccepted}
            onClick={() => void retrySettingsLoad()}
          >
            {t("speechSettings.retryLoad")}
          </Button>
        </div>
      )}
      {voicesError && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-warning/40 p-3 text-sm"
        >
          <span>{t("speechSettings.voicesUnavailableDescription")}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!policiesAccepted}
            onClick={() => void retryVoices()}
          >
            {t("speechSettings.retryVoices")}
          </Button>
        </div>
      )}

      <Tabs
        value={activeTab}
        onValueChange={(value) => {
          if (value !== "voices") stopVoicePreview();
          setActiveTab(value);
        }}
        className="space-y-4"
      >
        <TabsList className="group-data-[orientation=horizontal]/tabs:h-auto min-h-9 w-full flex-wrap gap-1 p-1 sm:w-fit">
          <TabsTrigger
            value="general"
            className="h-auto min-h-8 flex-none whitespace-nowrap text-center"
          >
            {t("speechSettings.general")}
          </TabsTrigger>
          <TabsTrigger
            value="voices"
            className="h-auto min-h-8 flex-none whitespace-nowrap text-center"
          >
            {t("speechSettings.voiceChanges")}
          </TabsTrigger>
          <TabsTrigger
            value="lexicon"
            className="h-auto min-h-8 flex-none whitespace-nowrap text-center"
          >
            {t("speechSettings.lexicon")}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="general">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">{t("speechSettings.speakingRate")}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <Label htmlFor="speech-rate">{t("speechSettings.speakingRate")}</Label>
                <div className="flex flex-wrap items-center gap-3">
                  <Input
                    id="speech-rate"
                    aria-label={t("speechSettings.speakingRate")}
                    type="number"
                    min="0.5"
                    max="2"
                    step="0.05"
                    disabled={!loaded}
                    {...form.register("speakingRate", { valueAsNumber: true })}
                    className="w-28"
                  />
                  <span className="text-xs text-muted-foreground">
                    {t("speechSettings.rateRange")}
                  </span>
                </div>
                <div className="space-y-2 border-t border-border/40 pt-4">
                  <Label htmlFor="chat-during-dialogue">
                    {t("speechSettings.chatDuringDialogue")}
                  </Label>
                  <Select
                    value={form.watch("chatDuringDialogue")}
                    onValueChange={(value: SpeechSettingsDraft["chatDuringDialogue"]) =>
                      form.setValue("chatDuringDialogue", value, { shouldDirty: true })
                    }
                    disabled={!loaded}
                  >
                    <SelectTrigger
                      id="chat-during-dialogue"
                      aria-describedby="chat-during-dialogue-description"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(["finish-current", "interleave", "interrupt"] as const).map((mode) => (
                        <SelectItem key={mode} value={mode}>
                          {t(`speechSettings.chatDuringDialogueModes.${mode}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p
                    id="chat-during-dialogue-description"
                    className="text-xs text-muted-foreground"
                  >
                    {t(
                      `speechSettings.chatDuringDialogueDescriptions.${form.watch("chatDuringDialogue")}`,
                    )}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="voices">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">{t("speechSettings.voiceChanges")}</CardTitle>
              <p className="text-xs text-muted-foreground">
                {t("speechSettings.voiceDescription")}
              </p>
            </CardHeader>
            <CardContent className="space-y-3">
              {voiceRows.fields.map((field, index) => {
                const selectedVoice = form.watch(`voiceOverrides.${index}.voice`);
                const previewing = previewingVoiceRow === index;
                const loadingPreview = loadingPreviewRow === index;
                return (
                  <div className="space-y-1" key={field.id}>
                    <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto]">
                      <Input
                        aria-label={t("speechSettings.character")}
                        placeholder={t("speechSettings.character")}
                        disabled={!loaded}
                        {...form.register(`voiceOverrides.${index}.key`)}
                      />
                      <div className="flex min-w-0 gap-2">
                        <Select
                          value={selectedVoice || undefined}
                          onValueChange={(voice) => {
                            stopVoicePreview();
                            setPreviewErrorRow(null);
                            form.setValue(`voiceOverrides.${index}.voice`, voice, {
                              shouldDirty: true,
                            });
                            setValidationError(null);
                          }}
                          disabled={!loaded || voicesError}
                        >
                          <SelectTrigger
                            aria-label={t("speechSettings.voice")}
                            className="min-w-0 flex-1"
                          >
                            <SelectValue
                              placeholder={
                                voicesError
                                  ? t("speechSettings.voicesUnavailable")
                                  : t("speechSettings.chooseVoice")
                              }
                            />
                          </SelectTrigger>
                          <SelectContent>
                            {selectedVoice && !voices.includes(selectedVoice) && (
                              <SelectItem value={selectedVoice}>
                                {t("speechSettings.unavailableVoice", { voice: selectedVoice })}
                              </SelectItem>
                            )}
                            {voices.map((voice) => (
                              <SelectItem key={voice} value={voice}>
                                {voice}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-sm"
                          aria-label={
                            previewing
                              ? t("speechSettings.stopPreview")
                              : t("speechSettings.previewVoice")
                          }
                          aria-pressed={previewing}
                          disabled={
                            !active ||
                            !policiesAccepted ||
                            !loaded ||
                            !selectedVoice ||
                            !voices.includes(selectedVoice)
                          }
                          onClick={() => void playVoicePreview(index, selectedVoice)}
                        >
                          {previewing ? (
                            loadingPreview ? (
                              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                            ) : (
                              <Square className="size-3.5" aria-hidden="true" />
                            )
                          ) : (
                            <Play className="size-4" aria-hidden="true" />
                          )}
                        </Button>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={t("speechSettings.removeVoice")}
                        disabled={!loaded}
                        onClick={() => {
                          stopVoicePreview();
                          voiceRows.remove(index);
                        }}
                        className="justify-self-end sm:justify-self-auto"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                    {previewErrorRow === index && (
                      <p className="text-xs text-destructive" role="status">
                        {t("speechSettings.previewFailed")}
                      </p>
                    )}
                  </div>
                );
              })}
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!loaded}
                onClick={() => voiceRows.append({ key: "", voice: "" })}
              >
                <Plus className="size-3.5" /> {t("speechSettings.addVoice")}
              </Button>
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="lexicon">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">{t("speechSettings.lexicon")}</CardTitle>
              <p className="text-xs text-muted-foreground">
                {t("speechSettings.lexiconDescription")}
              </p>
            </CardHeader>
            <CardContent className="space-y-3">
              {lexiconRows.fields.map((field, index) => (
                <div
                  className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto]"
                  key={field.id}
                >
                  <Input
                    aria-label={t("speechSettings.term")}
                    placeholder={t("speechSettings.term")}
                    disabled={!loaded}
                    {...form.register(`lexicon.${index}.term`)}
                  />
                  <Input
                    aria-label={t("speechSettings.pronunciation")}
                    placeholder={t("speechSettings.pronunciation")}
                    disabled={!loaded}
                    {...form.register(`lexicon.${index}.pronunciation`)}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={t("speechSettings.removeTerm")}
                    disabled={!loaded}
                    onClick={() => lexiconRows.remove(index)}
                    className="justify-self-end sm:justify-self-auto"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!loaded}
                onClick={() => lexiconRows.append({ term: "", pronunciation: "" })}
              >
                <Plus className="size-3.5" /> {t("speechSettings.addTerm")}
              </Button>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
      <section aria-label={t("speechSettings.title")} className="space-y-4">
        {conflict && (
          <div className="rounded-md border border-warning/40 bg-warning/5 p-3 text-sm">
            <p className="font-medium">
              {t("speechSettings.latestRevision", { revision: conflict.revision })}
            </p>
            <p className="mt-2">
              {t("speechSettings.speakingRate")}: {conflict.speakingRate}×
            </p>
            <p className="mt-1">
              {t("speechSettings.chatDuringDialogue")}:{" "}
              {t(`speechSettings.chatDuringDialogueModes.${conflict.chatDuringDialogue}`)}
            </p>
            <ul className="mt-1 list-inside list-disc">
              {Object.entries(conflict.voiceOverrides).map(([key, voice]) => (
                <li key={`${key}:${voice}`}>
                  {key} → {voice}
                </li>
              ))}
              {conflict.lexicon.map((entry) => (
                <li key={`${entry.term}:${entry.pronunciation}`}>
                  {entry.term} → {entry.pronunciation}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted-foreground">{t("speechSettings.draftKept")}</p>
          </div>
        )}

        {validationError && (
          <p role="alert" className="text-sm text-destructive">
            {t(`speechSettings.validation.${validationError}`)}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3 border-t border-border/40 pt-4">
          {failedDraftRef.current !== null && !conflict && (
            <Button
              type="button"
              variant="outline"
              disabled={!loaded || !voicesLoaded || saving || !dirty}
              onClick={() => void retrySave()}
            >
              {t("speechSettings.retrySave")}
            </Button>
          )}
          {conflict && (
            <Button
              type="button"
              variant="outline"
              disabled={!voicesLoaded || saving || !dirty}
              onClick={() => void save(conflict.revision, true, converted.draft)}
            >
              {t("speechSettings.retry", { revision: conflict.revision })}
            </Button>
          )}
          {status && (
            <p role="status" aria-live="polite" className="text-xs text-muted-foreground">
              {status}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
