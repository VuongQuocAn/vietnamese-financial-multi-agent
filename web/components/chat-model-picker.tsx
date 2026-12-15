"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

import { useAccount } from "./account";

const cloudModels = ["gpt-4o-mini", "gpt-6-luna"];
const localModels = [...cloudModels, "gpt-6.2-sol"];

export function ChatModelPicker({
  value,
  disabled,
  onChange,
}: {
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const models = useAccount().mode === "local" ? localModels : cloudModels;
  const listId = useId();
  const root = useRef<HTMLDivElement>(null);
  const [highlight, setHighlight] = useState<number | null>(null);
  const open = highlight !== null && !disabled;
  const current = Math.max(0, models.indexOf(value));
  useEffect(() => {
    if (!open) return;
    function closeOutside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setHighlight(null);
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);

  function choose(index: number) {
    setHighlight(null);
    if (models[index] !== value) onChange(models[index]);
  }

  return (
    <div ref={root} className="chat-model-picker">
      <button
        type="button"
        role="combobox"
        className="chat-secondary model-trigger"
        aria-label="Model QA"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-haspopup="listbox"
        aria-disabled={disabled}
        aria-activedescendant={open ? `${listId}-${highlight}` : undefined}
        onBlur={() => setHighlight(null)}
        onClick={() => {
          if (!disabled) setHighlight(open ? null : current);
        }}
        onKeyDown={(event) => {
          if (disabled) return;
          switch (event.key) {
            case "ArrowDown":
            case "ArrowUp":
              event.preventDefault();
              setHighlight(
                open
                  ? (highlight +
                      (event.key === "ArrowDown" ? 1 : -1) +
                      models.length) %
                      models.length
                  : current,
              );
              break;
            case "Home":
            case "End":
              if (open) {
                event.preventDefault();
                setHighlight(event.key === "Home" ? 0 : models.length - 1);
              }
              break;
            case "Enter":
            case " ":
              event.preventDefault();
              if (open) choose(highlight);
              else setHighlight(current);
              break;
            case "Escape":
              if (open) {
                event.preventDefault();
                setHighlight(null);
              }
              break;
          }
        }}
      >
        {value}
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {open && (
        <ul
          role="listbox"
          aria-label="Model QA"
          id={listId}
          className="model-options"
        >
          {models.map((model, index) => (
            <li
              role="option"
              key={model}
              id={`${listId}-${index}`}
              aria-selected={model === value}
              data-active={index === highlight}
              onPointerMove={() => setHighlight(index)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(index)}
            >
              {model}
              {model === value && <Check size={16} aria-hidden="true" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
