"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  findFamily,
  findOperator,
  operatorSuggestionLabel,
  searchOperatorIndex,
  type OperatorIndex,
  type OperatorSuggestion,
} from "@/lib/operator-index";

const DEBOUNCE_MS = 150;

export function OperatorSearch({
  index,
  opid,
  company,
  families,
}: {
  index: OperatorIndex;
  opid: string;
  company: string;
  families: { slug: string; display_name: string }[];
}) {
  const listId = useId();
  const helpId = useId();
  const initial = initialLabel(index, opid, company);
  const [text, setText] = useState(initial);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [selectedOpid, setSelectedOpid] = useState(opid);
  const [selectedCompany, setSelectedCompany] = useState(company);
  const [committed, setCommitted] = useState(initial);
  const optionRefs = useRef<Array<HTMLLIElement | null>>([]);

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(text), DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [text]);

  const suggestions = useMemo(() => {
    if (!open || text.trim() === "" || text === committed) return [];
    return searchOperatorIndex(index, query);
  }, [committed, index, open, query, text]);

  useEffect(() => {
    setActive(-1);
  }, [query]);

  useEffect(() => {
    optionRefs.current[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function selectSuggestion(suggestion: OperatorSuggestion) {
    if (suggestion.kind === "family") {
      setSelectedCompany(suggestion.company);
      setSelectedOpid("");
      setText(suggestion.label);
      setCommitted(suggestion.label);
    } else {
      setSelectedCompany("");
      setSelectedOpid(suggestion.opid);
      setText(suggestion.label);
      setCommitted(suggestion.label);
    }
    setOpen(false);
  }

  function onTextChange(value: string) {
    setText(value);
    setOpen(true);
    if (value.trim() === "") {
      setSelectedOpid("");
      setSelectedCompany("");
      setCommitted("");
    } else if (value !== committed) {
      setSelectedOpid("");
      setSelectedCompany("");
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setQuery(text);
      setOpen(true);
      setActive((current) => {
        if (suggestions.length === 0) return 0;
        return current < 0 ? 0 : (current + 1) % suggestions.length;
      });
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      setActive((current) => {
        if (suggestions.length === 0) return 0;
        return current <= 0 ? suggestions.length - 1 : current - 1;
      });
      return;
    }
    if (event.key === "Escape") {
      setOpen(false);
      return;
    }
    if (event.key === "Enter" && open && suggestions.length > 0) {
      event.preventDefault();
      const pick = suggestions[active] ?? suggestions[0];
      if (pick) selectSuggestion(pick);
    }
  }

  const activeId = open && suggestions[active] ? `${listId}-${suggestions[active].id}` : undefined;

  return (
    <>
      <label className="field-label" htmlFor="company">
        Company
        <select
          id="company"
          className="select"
          name="company"
          value={selectedCompany}
          onChange={(event) => {
            const slug = event.target.value;
            setSelectedCompany(slug);
            setSelectedOpid("");
            const family = families.find((item) => item.slug === slug);
            const label = family?.display_name ?? "";
            setText(label);
            setCommitted(label);
            setOpen(false);
          }}
        >
          <option value="">All companies</option>
          <optgroup label="Operators sharing PHMSA safety programs">
            {families.map((family) => (
              <option key={family.slug} value={family.slug}>
                {family.display_name}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      <div className="operator-search">
        <label className="field-label" htmlFor="operator-search">
          Operator or company
          <div className="operator-search-field">
            <input
              id="operator-search"
              className="field"
              role="combobox"
              type="text"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              aria-autocomplete="list"
              aria-expanded={open && suggestions.length > 0}
              aria-controls={listId}
              aria-activedescendant={activeId}
              aria-describedby={helpId}
              value={text}
              placeholder="Sunoco, Energy Transfer…"
              onChange={(event) => onTextChange(event.target.value)}
              onFocus={() => setOpen(true)}
              onKeyDown={onKeyDown}
              onBlur={() => window.setTimeout(() => setOpen(false), 120)}
            />
            <ul id={listId} className="operator-suggestions" role="listbox" hidden={suggestions.length === 0}>
              {suggestions.map((suggestion, index) => (
                <li
                  key={suggestion.id}
                  id={`${listId}-${suggestion.id}`}
                  role="option"
                  aria-selected={index === active}
                  ref={(node) => {
                    optionRefs.current[index] = node;
                  }}
                  className={index === active ? "is-active" : undefined}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => selectSuggestion(suggestion)}
                >
                  <span className="operator-suggestion-label">{suggestion.label}</span>
                  <span className="operator-suggestion-detail">{suggestion.detail}</span>
                </li>
              ))}
            </ul>
          </div>
          <span className="field-help" id={helpId}>
            Type a name. A family is operators sharing PHMSA safety programs.
          </span>
        </label>
        <div className="sr-only" aria-live="polite">
          {open && text.trim() && text !== committed ? `${suggestions.length} suggestions` : ""}
        </div>
        <input type="hidden" name="opid" value={selectedOpid} />
      </div>
    </>
  );
}

function initialLabel(index: OperatorIndex, opid: string, company: string): string {
  if (opid) {
    const operator = findOperator(index, opid);
    return operator ? operatorSuggestionLabel(operator) : `OpID ${opid}`;
  }
  if (company) return findFamily(index, company)?.name ?? "";
  return "";
}
