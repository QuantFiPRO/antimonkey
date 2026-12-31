import { useMemo, useState } from "react";
import { LINE_NODES } from "./tollboothChain";
import { chainEdges, nodeStatus, type OfftakeRow, type ProjectRow } from "./tollboothLine";
import { BeyondRail, LineReadout, type Selection } from "./TollboothReadout";
import { RouteStrips, Schematic } from "./TollboothSchematic";
import { FlowLegend, SectionHead, useMeasuredWidth } from "./tollboothUi";

const SCHEMATIC_MIN_WIDTH = 700;

function chainNodes(edges: Set<string> | null, nodeId: string | null): Set<string> | null {
  if (!edges || !nodeId) return null;
  const ids = new Set<string>([nodeId]);
  for (const id of edges) for (const end of id.split(">")) ids.add(end);
  return ids;
}

export function TollboothLineSection({ projects, offtake }: { projects: readonly ProjectRow[]; offtake: readonly OfftakeRow[] }) {
  const [measureRef, width] = useMeasuredWidth<HTMLDivElement>();
  const [selection, setSelection] = useState<Selection>({ kind: "node", id: "thompson-falls" });
  const [hovered, setHovered] = useState<string | null>(null);
  const statusById = useMemo(() => new Map(LINE_NODES.map((node) => [node.id, nodeStatus(node, projects)])), [projects]);
  const focusId = hovered ?? (selection.kind === "node" ? selection.id : null);
  const litEdges = useMemo(() => chainEdges(focusId), [focusId]);
  const litNodes = useMemo(() => chainNodes(litEdges, focusId), [litEdges, focusId]);
  const selectedNode = selection.kind === "node" ? selection.id : null;
  const select = (id: string) => setSelection({ kind: "node", id });

  return (
    <section className="tb-section">
      <SectionHead id="tb-line" index="01" title="The Line" aside={<FlowLegend />} />
      <div ref={measureRef} className="tb-line-frame">
        {width >= SCHEMATIC_MIN_WIDTH ? (
          <Schematic width={width} statusById={statusById} projects={projects} litEdges={litEdges} litNodes={litNodes}
            selectedId={selectedNode} onSelect={select} onHover={setHovered} />
        ) : width > 0 ? (
          <RouteStrips statusById={statusById} selectedId={selectedNode} onSelect={select} />
        ) : null}
      </div>
      <LineReadout selection={selection} projects={projects} offtake={offtake} statusById={statusById} />
      <BeyondRail projects={projects} selectedId={selection.kind === "beyond" ? selection.id : null} onSelect={(id) => setSelection({ kind: "beyond", id })} />
    </section>
  );
}
