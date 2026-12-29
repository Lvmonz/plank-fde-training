"use client";

import {
  useEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
} from "react";
import { Check, Copy } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function CodeBlock({
  children,
  className,
  ...props
}: ComponentPropsWithoutRef<"pre">) {
  const preRef = useRef<HTMLPreElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  async function handleCopy() {
    const text = preRef.current?.textContent ?? "";
    if (!text) {
      return;
    }

    try {
      await navigator.clipboard?.writeText(text);
      setCopied(true);
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      timerRef.current = setTimeout(() => {
        setCopied(false);
      }, 2000);
    } catch {
      // Clipboard API may be unavailable or denied in restricted contexts.
    }
  }

  return (
    <div
      data-slot="code-block"
      className="group relative my-3 overflow-hidden rounded-lg border border-border bg-[var(--hljs-bg)]"
    >
      <div className="flex items-center justify-end border-b border-border/70 px-2.5 py-1">
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => {
            void handleCopy();
          }}
          aria-label={copied ? "Copied code" : "Copy code"}
          className="h-6 gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          {copied ? (
            <>
              <Check aria-hidden="true" className="size-3" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy aria-hidden="true" className="size-3" />
              <span>Copy</span>
            </>
          )}
        </Button>
      </div>
      <pre
        ref={preRef}
        className={cn(
          "m-0 overflow-x-auto bg-transparent p-3.5 font-mono text-xs leading-relaxed text-[var(--hljs-fg)]",
          className,
        )}
        {...props}
      >
        {children}
      </pre>
    </div>
  );
}
