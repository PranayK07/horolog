"use client";

import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { IntentError } from "@/app/components/IntentControls";
import { CornerDownLeft } from "lucide-react";
import { api } from "@/app/lib/api";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

const TEMPLATES = [
  { label: "Study", duration: "2h", value: "study algorithms for 2 hours" },
  { label: "Read", duration: "30m", value: "read for 30 minutes" },
  { label: "Project", duration: "1h", value: "work on my project for 1 hour" },
];

export function CommandBar({
  open,
  onClose,
  onCaptured,
}: {
  open: boolean;
  onClose: () => void;
  onCaptured: () => void;
}) {
  const prompt = useRef<HTMLTextAreaElement>(null);
  const [input, setInput] = useState("");
  const [provider, setProvider] = useState("default");
  const [defaultModel, setDefaultModel] = useState("Configured model");
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setApiKey("");
    if (open) {
      setError(null);
      setInput("");
      setProvider("default");
      const controller = new AbortController();
      void api.aiModel(controller.signal)
        .then((cfg) => {
          if (cfg?.model && !controller.signal.aborted) {
            setDefaultModel(cfg.provider === "ollama" ? "Ollama · " + cfg.model : cfg.model);
          }
        }).catch(() => {});
      return () => controller.abort();
    }
  }, [open]);

  const handleSubmit = async () => {
    if (!input.trim() || busy) return;
    setBusy(true);
    setError(null);

    let model = "default";
    if (provider === "openai") {
      model = "gpt-4o";
    } else if (provider === "anthropic") {
      model = "claude-3-5-sonnet-latest";
    }

    const customKey = (provider === "openai" || provider === "anthropic") ? apiKey.trim() : undefined;

    try {
      await api.capture(input.trim(), provider, model, customKey);
      onCaptured();
      onClose();
    } catch (caught) {
      const reason = caught instanceof Error ? caught.message : "Could not read that request.";
      setError(reason);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !busy) onClose(); }}>
      <DialogContent
        closeDisabled={busy}
        aria-label="Describe what you need time for"
        className="max-w-xl gap-4"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          prompt.current?.focus();
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-related pr-10 pl-1">
          <DialogTitle>Flexible task</DialogTitle>
          <Select value={provider} disabled={busy} onValueChange={(next) => {
            // Never submit a credential to a different provider.
            setApiKey("");
            setProvider(next);
          }}>
            <SelectTrigger aria-label="Select LLM Engine" className="w-44 max-w-full text-caption font-medium">
              <SelectValue placeholder="Select LLM Engine" />
            </SelectTrigger>
            <SelectContent className="z-[99]">
              <SelectItem value="default">{defaultModel}</SelectItem>
              <SelectItem value="openai">OpenAI (GPT-4o)</SelectItem>
              <SelectItem value="anthropic">Anthropic (Claude 3.5)</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-3">
          {(provider === "openai" || provider === "anthropic") && (
            <Input
              key={provider}
              type="password"
              autoComplete="off"
              aria-label={`${provider === "openai" ? "OpenAI" : "Anthropic"} API key`}
              placeholder={`${provider === "openai" ? "OpenAI" : "Anthropic"} API key`}
              value={apiKey}
              disabled={busy}
              onChange={(e) => setApiKey(e.target.value)}
              className="h-10"
            />
          )}
          {error && (
            <IntentError>
              {error}
              <p className="mt-1 text-[13px] font-normal">Your prompt is still here. You can edit it and retry.</p>
            </IntentError>
          )}
          <Textarea
            ref={prompt}
            aria-label="Describe what you need time for"
            placeholder="Write a project report for 45 minutes"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            readOnly={busy}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void handleSubmit();
              }
            }}
            className="min-h-28 resize-none p-3 text-body leading-relaxed"
          />
          <div role="group" aria-label="Quick templates" className="grid grid-cols-3 gap-related sm:flex">
            {TEMPLATES.map(({ label, value, duration }) => (
              <button
                key={label}
                type="button"
                disabled={busy}
                aria-pressed={input === value}
                onClick={() => {
                  setInput(value);
                  prompt.current?.focus();
                }}
                className="inline-flex min-h-9 flex-col items-center justify-center rounded-control border border-line px-2 py-1 text-caption font-medium hover:border-accent/50 hover:bg-ai-soft aria-pressed:border-accent aria-pressed:bg-ai-soft aria-pressed:text-ai-ink disabled:opacity-50 pointer-coarse:min-h-11 motion-safe:transition-[scale,background-color,border-color] motion-safe:enabled:active:scale-[0.97] min-[400px]:flex-row min-[400px]:gap-1.5 sm:px-3"
              >
                {label} <span className="tabular-nums font-normal text-fg-muted">{duration}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
          <DialogDescription className="max-w-60 pl-1 text-caption leading-snug">
            Use Plan with AI for times and repeats.
          </DialogDescription>
          <div className="ml-auto flex gap-related">
            <Button variant="ghost" disabled={busy} onClick={onClose}>Cancel</Button>
            <Button onClick={handleSubmit} loading={busy} disabled={!input.trim()}>
              {busy ? "Scheduling…" : "Schedule"}
              {!busy && <CornerDownLeft aria-hidden />}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
