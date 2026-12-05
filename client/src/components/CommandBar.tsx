import { useEffect, useRef, useState } from 'react';
import { Command, CornerDownLeft, Mic, MicOff, Sparkles, X } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { runUserIntent } from '../engine/runIntent';

const EXAMPLE_PROMPTS = [
  'Find why payments failed today',
  "Prepare a report of last month's failed payments",
  'Compare transactions TX-1001, TX-1002 and TX-1003',
  'Refund transaction TX-1001',
  'show me the bad ones',
  'Show ACH transactions over ₹1000',
];

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function CommandBar() {
  const [query, setQuery] = useState('');
  const [listening, setListening] = useState(false);
  const commandModalOpen = useAppStore((s) => s.commandModalOpen);
  const setCommandModalOpen = useAppStore((s) => s.setCommandModalOpen);
  const isRunning = useAppStore((s) => s.workflow.isRunning);
  const llmConfigured = useAppStore((s) => s.llmConfigured);
  const forceRuleBasedParser = useAppStore((s) => s.forceRuleBasedParser);

  const modalInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const speechSupported =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
        .SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
    );

  // Global Ctrl/Cmd+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandModalOpen(!useAppStore.getState().commandModalOpen);
      } else if (e.key === 'Escape' && useAppStore.getState().commandModalOpen) {
        setCommandModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setCommandModalOpen]);

  useEffect(() => {
    if (commandModalOpen) {
      setTimeout(() => modalInputRef.current?.focus(), 40);
    }
  }, [commandModalOpen]);

  const submitCommand = async (textToRun: string) => {
    if (!textToRun.trim() || isRunning) return;
    setQuery('');
    await runUserIntent(textToRun);
  };

  const toggleVoice = () => {
    if (!speechSupported) return;
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) return;

    const rec = new SpeechRec();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) {
        setQuery(transcript);
        void submitCommand(transcript);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  return (
    <>
      {/* Always-visible header command input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitCommand(query);
        }}
        className="relative flex items-center w-full"
      >
        <Sparkles className="w-4 h-4 text-indigo-500 absolute left-3 pointer-events-none" />
        <input
          type="text"
          value={query}
          maxLength={400}
          onChange={(e) => setQuery(e.target.value)}
          placeholder='State a goal (e.g. "Find why payments failed today")...'
          aria-label="IntentOS Command Bar"
          className="w-full pl-9 pr-32 py-1.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />

        <div className="absolute right-1.5 flex items-center gap-1">
          {speechSupported && (
            <button
              type="button"
              onClick={toggleVoice}
              title={listening ? 'Stop voice input' : 'Speak a command (Web Speech API)'}
              aria-label="Voice command input"
              className={`p-1.5 rounded-lg transition cursor-pointer ${
                listening
                  ? 'bg-rose-500 text-white animate-pulse'
                  : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
            >
              {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            </button>
          )}

          <button
            type="button"
            onClick={() => setCommandModalOpen(true)}
            title="Open Command Palette (Ctrl/Cmd+K)"
            className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[11px] font-mono rounded border border-slate-300 dark:border-slate-700 text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Command className="w-3 h-3" />K
          </button>

          <button
            type="submit"
            disabled={!query.trim() || isRunning}
            aria-label="Run intent"
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white cursor-pointer"
          >
            Run
            <CornerDownLeft className="w-3 h-3" />
          </button>
        </div>
      </form>

      {/* Ctrl/Cmd+K Command Palette Modal */}
      {commandModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="IntentOS Command Palette"
          onClick={() => setCommandModalOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-start justify-center pt-20 px-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitCommand(query);
              }}
              className="flex items-center gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-800"
            >
              <Sparkles className="w-5 h-5 text-indigo-500 shrink-0" />
              <input
                ref={modalInputRef}
                type="text"
                value={query}
                maxLength={400}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Type an operational goal..."
                className="flex-1 bg-transparent text-sm focus:outline-none"
              />
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500">
                {llmConfigured && !forceRuleBasedParser ? 'Gemini + Fallback' : 'Rule-Based Engine'}
              </span>
              <button
                type="button"
                onClick={() => setCommandModalOpen(false)}
                aria-label="Close command palette"
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </form>

            <div className="p-3 space-y-1">
              <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Example Intent Prompts
              </div>
              {EXAMPLE_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  onClick={() => void submitCommand(prompt)}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm text-left hover:bg-indigo-500/10 hover:text-indigo-600 dark:hover:text-indigo-300 transition cursor-pointer"
                >
                  <span>&ldquo;{prompt}&rdquo;</span>
                  <CornerDownLeft className="w-3.5 h-3.5 opacity-50" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
