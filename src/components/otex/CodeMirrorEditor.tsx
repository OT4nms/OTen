import { useEffect, useRef } from "react";
import { EditorState, Compartment } from "@codemirror/state";
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  drawSelection,
  rectangularSelection,
  crosshairCursor,
} from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { search, searchKeymap, highlightSelectionMatches } from "@codemirror/search";
import {
  defaultHighlightStyle,
  syntaxHighlighting,
  indentOnInput,
  bracketMatching,
  foldGutter,
  foldKeymap,
} from "@codemirror/language";
import { autocompletion, completionKeymap, closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { oneDark } from "@codemirror/theme-one-dark";
import { javascript } from "@codemirror/lang-javascript";
import { python } from "@codemirror/lang-python";
import { html } from "@codemirror/lang-html";
import { css } from "@codemirror/lang-css";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { sql } from "@codemirror/lang-sql";
import { cpp } from "@codemirror/lang-cpp";
import { java } from "@codemirror/lang-java";
import { rust } from "@codemirror/lang-rust";
import { php } from "@codemirror/lang-php";
import { xml } from "@codemirror/lang-xml";

interface CodeMirrorEditorProps {
  value: string;
  language: string;
  readOnly?: boolean;
  isLightTheme?: boolean;
  onChange: (next: string) => void;
  onSave?: () => void;
  onCursorChange?: (line: number, col: number) => void;
}

function getLanguageExtension(lang: string) {
  const l = String(lang || "").toLowerCase();
  if (l === "typescript" || l === "ts") return javascript({ typescript: true });
  if (l === "tsx") return javascript({ typescript: true, jsx: true });
  if (l === "javascript" || l === "js" || l === "mjs" || l === "cjs") return javascript({ jsx: false });
  if (l === "jsx") return javascript({ jsx: true });
  if (l === "python" || l === "py") return python();
  if (l === "html" || l === "htm") return html();
  if (l === "css" || l === "scss") return css();
  if (l === "json") return json();
  if (l === "markdown" || l === "md") return markdown();
  if (l === "sql") return sql();
  if (l === "c" || l === "cpp" || l === "h" || l === "csharp" || l === "cs") return cpp();
  if (l === "java" || l === "kotlin" || l === "kt") return java();
  if (l === "rust" || l === "rs") return rust();
  if (l === "php") return php();
  if (l === "xml" || l === "svg") return xml();
  return [];
}

function buildLightTheme() {
  return EditorView.theme(
    {
      "&": {
        backgroundColor: "#ffffff",
        color: "#111827",
        height: "100%",
        fontSize: "13px",
      },
      ".cm-scroller": {
        fontFamily: '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        lineHeight: "1.6",
      },
      ".cm-gutters": {
        backgroundColor: "#f5f6f8",
        color: "#6b7280",
        borderRight: "1px solid rgba(15, 23, 42, 0.08)",
      },
      ".cm-activeLineGutter": {
        backgroundColor: "#e8ebf0",
        color: "#111827",
      },
      ".cm-activeLine": {
        backgroundColor: "rgba(15, 23, 42, 0.035)",
      },
      ".cm-panels": {
        backgroundColor: "#f5f6f8",
        color: "#111827",
        borderBottom: "1px solid rgba(15, 23, 42, 0.1)",
      },
    },
    { dark: false }
  );
}

function buildDarkBaseTheme() {
  return EditorView.theme(
    {
      "&": {
        height: "100%",
        fontSize: "13px",
        backgroundColor: "var(--j-bg)",
      },
      ".cm-scroller": {
        fontFamily: '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        lineHeight: "1.6",
      },
      ".cm-gutters": {
        backgroundColor: "var(--j-bg-sub)",
        borderRight: "1px solid var(--j-border)",
      },
      ".cm-activeLine": {
        backgroundColor: "rgba(255, 255, 255, 0.04)",
      },
    },
    { dark: true }
  );
}

export function CodeMirrorEditor({
  value,
  language,
  readOnly = false,
  isLightTheme = false,
  onChange,
  onSave,
  onCursorChange,
}: CodeMirrorEditorProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const langComp = useRef(new Compartment());
  const themeComp = useRef(new Compartment());
  const readOnlyComp = useRef(new Compartment());
  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);
  const onCursorRef = useRef(onCursorChange);
  const suppressUpdate = useRef(false);

  onChangeRef.current = onChange;
  onSaveRef.current = onSave;
  onCursorRef.current = onCursorChange;

  useEffect(() => {
    if (!hostRef.current) return;
    const state = EditorState.create({
      doc: value,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        foldGutter(),
        drawSelection(),
        rectangularSelection(),
        crosshairCursor(),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        autocompletion(),
        highlightSelectionMatches(),
        search({ top: true }),
        syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
        langComp.current.of(getLanguageExtension(language)),
        themeComp.current.of(isLightTheme ? buildLightTheme() : [oneDark, buildDarkBaseTheme()]),
        readOnlyComp.current.of(EditorState.readOnly.of(readOnly)),
        keymap.of([
          {
            key: "Mod-s",
            run: () => {
              onSaveRef.current?.();
              return true;
            },
          },
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...searchKeymap,
          ...historyKeymap,
          ...foldKeymap,
          ...completionKeymap,
          indentWithTab,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !suppressUpdate.current) {
            onChangeRef.current(update.state.doc.toString());
          }
          if ((update.selectionSet || update.docChanged) && onCursorRef.current) {
            const pos = update.state.selection.main.head;
            const line = update.state.doc.lineAt(pos);
            onCursorRef.current(line.number, pos - line.from + 1);
          }
        }),
      ],
    });
    const view = new EditorView({ state, parent: hostRef.current });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (value !== current) {
      suppressUpdate.current = true;
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
      suppressUpdate.current = false;
    }
  }, [value]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: langComp.current.reconfigure(getLanguageExtension(language)),
    });
  }, [language]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: themeComp.current.reconfigure(isLightTheme ? buildLightTheme() : [oneDark, buildDarkBaseTheme()]),
    });
  }, [isLightTheme]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: readOnlyComp.current.reconfigure(EditorState.readOnly.of(readOnly)),
    });
  }, [readOnly]);

  return <div ref={hostRef} className="w-full h-full min-h-0 overflow-hidden text-left" dir="ltr" />;
}
