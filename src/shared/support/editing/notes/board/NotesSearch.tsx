import type { Ref } from "react";
import type { InputRef } from "antd";
import { SearchInput } from "../../../../components/shell/navigation/toolbar/SearchInput";

export function NotesSearch({
  value,
  onChange,
  inputRef,
}: {
  value: string;
  onChange: (next: string) => void;
  inputRef?: Ref<InputRef>;
}) {
  return <SearchInput className="content-search" placeholder="Search notes…" value={value} onChange={onChange} inputRef={inputRef} shortcut />;
}
