"use client";

import { Check, ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

export interface SelectOption<T extends string | number> {
  value: T;
  label: string;
  disabled?: boolean;
}

interface SelectProps<T extends string | number> {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  /** Put on the trigger, so a `<label htmlFor>` names it. */
  id?: string;
  "aria-label"?: string;
  /** Size the control to its content instead of the full width. */
  inline?: boolean;
  disabled?: boolean;
}

/** A dropdown styled like the rest of the app, unlike a native `<select>` menu. */
export function Select<T extends string | number>({
  value,
  options,
  onChange,
  id,
  inline = false,
  disabled = false,
  "aria-label": ariaLabel,
}: SelectProps<T>) {
  const listId = useId();
  const root = useRef<HTMLDivElement | null>(null);
  const list = useRef<HTMLUListElement | null>(null);
  const [open, setOpen] = useState(false);
  const [above, setAbove] = useState(false);
  const selectedIndex = options.findIndex((option) => option.value === value);
  const [active, setActive] = useState(Math.max(0, selectedIndex));
  const selected = options[selectedIndex];

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    list.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const show = () => {
    const box = root.current?.getBoundingClientRect();
    if (box) {
      const below = window.innerHeight - box.bottom;
      setAbove(below < 280 && box.top > below);
    }
    setActive(Math.max(0, selectedIndex));
    setOpen(true);
  };

  const step = (from: number, direction: 1 | -1) => {
    for (let index = from + direction; index >= 0 && index < options.length; index += direction) {
      if (!options[index].disabled) return index;
    }
    return from;
  };

  const choose = (index: number) => {
    const option = options[index];
    if (!option || option.disabled) return;
    if (option.value !== value) onChange(option.value);
    setOpen(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const { key } = event;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(key)) {
        event.preventDefault();
        show();
      }
      return;
    }
    if (key === "Escape" || key === "Tab") {
      if (key === "Escape") event.preventDefault();
      setOpen(false);
    } else if (key === "ArrowDown" || key === "ArrowUp") {
      event.preventDefault();
      setActive((current) => step(current, key === "ArrowDown" ? 1 : -1));
    } else if (key === "Home" || key === "End") {
      event.preventDefault();
      setActive(key === "Home" ? step(-1, 1) : step(options.length, -1));
    } else if (key === "Enter" || key === " ") {
      event.preventDefault();
      choose(active);
    } else if (key.length === 1) {
      // Jump to the next option starting with the typed letter.
      const letter = key.toLowerCase();
      const order = options.map((_, index) => (active + 1 + index) % options.length);
      const match = order.find((index) => !options[index].disabled && options[index].label.toLowerCase().startsWith(letter));
      if (match !== undefined) setActive(match);
    }
  };

  return (
    <div ref={root} className={`select ${inline ? "select-inline" : ""}`}>
      <button
        id={id}
        type="button"
        className="select-input select-trigger"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
      >
        <span className="select-value">{selected?.label ?? ""}</span>
        <ChevronDown className="select-chevron" size={16} aria-hidden />
      </button>
      {open && (
        <ul ref={list} id={listId} role="listbox" className={`select-menu ${above ? "select-menu-above" : ""}`}>
          {options.map((option, index) => (
            <li
              key={String(option.value)}
              id={`${listId}-${index}`}
              data-index={index}
              role="option"
              aria-selected={option.value === value}
              aria-disabled={option.disabled || undefined}
              className={`select-option ${index === active ? "is-active" : ""}`}
              onPointerDown={(event) => event.preventDefault()}
              onPointerMove={() => !option.disabled && setActive(index)}
              onClick={() => choose(index)}
            >
              <span>{option.label}</span>
              {option.value === value && <Check size={15} aria-hidden />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
