import type { Ref } from "react";
import { Input, type InputRef } from "antd";
import { AmButton } from "../../../ui";
import "../../../../styles/primitives/widgets/search-input.css";

interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  inputRef?: Ref<InputRef>;
  className?: string;
  shortcut?: boolean;
}

export function SearchInput({ value, onChange, placeholder, inputRef, className = "", shortcut = false }: SearchInputProps) {
  return <div className={`am-search ${className}`}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>
    </svg>
    <Input ref={inputRef} className="am-search-input am-input-bare" type="search" aria-label={placeholder} placeholder={placeholder} value={value} onChange={event => onChange(event.target.value)}/>
    {shortcut && !value && <kbd className="am-kbd am-search-kbd">/</kbd>}
    {value && <AmButton className="am-search-clear" title="Clear search" aria-label="Clear search" onClick={() => onChange("")}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
    </AmButton>}
  </div>;
}
