import type { WheelMotion } from "./ProjectWheel";
import type { ProjectRecord } from "../../../../../support/model/types";
import { projectWheelPose,projectWheelStopOf } from "../../../../../utils/features/editorial/projects/projectWheel";
import { UsacLockup } from "../../../../shell/navigation/branding/UsacLockup";
import { ProjectFacts,ProjectPhoto,WheelChevron } from "./ProjectWheelParts";

interface RenderProjectWheelOptions {
  expanded: boolean;
  dragging: boolean;
  frozen: boolean;
  id: string;
  renderDetails: (project: ProjectRecord) => React.ReactNode;
  selected: ProjectRecord;
  stageRef: React.RefObject<HTMLDivElement | null>;
  layout: { cardWidth: number; cardHeight: number; ringRadius: number; ringScale: number; drumRadius: number; perspective: number; };
  step: (direction: number) => void;
  overview: () => void;
  selectProject: (index: number) => void;
  count: number;
  suppressClick: React.RefObject<boolean>;
  target: React.RefObject<WheelMotion>;
  drag: React.RefObject<{ pointerId: number; startY: number; startMotion: WheelMotion; startStop: number; stop: number; moved: boolean; } | null>;
  current: React.RefObject<WheelMotion>;
  frame: React.RefObject<number>;
  wheelTimer: React.RefObject<number | undefined>;
  wheelStart: React.RefObject<number | null>;
  setDragging: React.Dispatch<React.SetStateAction<boolean>>;
  size: { width: number; height: number; };
  moveToStop: (position: number) => void;
  publish: (next: WheelMotion) => void;
  finishDrag: (event: React.PointerEvent<HTMLDivElement>, cancelled?: boolean) => void;
  motion: WheelMotion;
  projects: ProjectRecord[];
  active: number;
  pictureUrl: (project: ProjectRecord) => string | null;
  counter: string | null;
  exportControl: React.ReactNode;
}

export function renderProjectWheel({
  expanded, dragging, frozen, id, renderDetails, selected, stageRef, layout, step, overview,
  selectProject, count, suppressClick, target, drag, current, frame, wheelTimer, wheelStart,
  setDragging, size, moveToStop, publish, finishDrag, motion, projects, active, pictureUrl, counter,
  exportControl,
}: RenderProjectWheelOptions) {
  return (
    <section className={`project-wheel${expanded ? " is-expanded" : ""}${dragging ? " is-dragging" : ""}${frozen ? " is-frozen" : ""}`} aria-label="Projects explorer">
      <div className="project-wheel-body">
        <aside id={`${id}-details`} className="project-wheel-details" aria-label="Selected project details">
          {expanded && <ProjectFacts>{renderDetails(selected)}</ProjectFacts>}
        </aside>

        <div
          ref={stageRef}
          className="project-wheel-stage"
          role="region"
          aria-roledescription="carousel"
          aria-label="Project photos. Scroll, drag vertically, or use the arrow keys to browse. Escape returns to the overview."
          tabIndex={frozen ? -1 : 0}
          style={{ perspective: layout.perspective }}
          onKeyDown={(event) => {
            if (frozen || event.altKey || event.ctrlKey || event.metaKey) return;
            if (["ArrowDown", "ArrowRight"].includes(event.key)) step(-1);
            else if (["ArrowUp", "ArrowLeft"].includes(event.key)) step(1);
            else if (event.key === "Escape") overview();
            else if (event.key === "Home") selectProject(0);
            else if (event.key === "End") selectProject(count - 1);
            else return;
            event.preventDefault();
          }}
          onPointerDown={(event) => {
            if (frozen || !event.isPrimary || event.button !== 0 || event.pointerType === "touch") return;
            suppressClick.current = false;
            const startStop = projectWheelStopOf(target.current, count);
            drag.current = { pointerId: event.pointerId, startY: event.clientY, startMotion: { ...current.current }, startStop, stop: startStop, moved: false };
          }}
          onPointerMove={(event) => {
            const gesture = drag.current;
            if (frozen || !gesture || gesture.pointerId !== event.pointerId) return;
            const delta = gesture.startY - event.clientY;
            if (!gesture.moved && Math.abs(delta) < 8) return;
            gesture.moved = true;
            cancelAnimationFrame(frame.current);
            frame.current = 0;
            window.clearTimeout(wheelTimer.current);
            wheelStart.current = null;
            event.currentTarget.setPointerCapture(event.pointerId);
            setDragging(true);
            gesture.stop = gesture.startStop + delta / Math.max(180, size.height * 0.42);
            moveToStop(gesture.stop);
            publish({ ...target.current });
          }}
          onPointerUp={(event) => finishDrag(event)}
          onPointerCancel={(event) => finishDrag(event, true)}
          onLostPointerCapture={(event) => finishDrag(event, true)}
          onClickCapture={(event) => {
            if (!suppressClick.current) return;
            event.preventDefault();
            event.stopPropagation();
            suppressClick.current = false;
          }}
        >
          <div className="project-wheel-rotor" style={{ transform: `translateZ(${-layout.drumRadius * motion.open}px)` }}>
            {projects.map((project, index) => {
              const pose = projectWheelPose(index, motion.rotation, motion.open, count, layout);
              return (
                <button
                  key={project.id}
                  type="button"
                  className={`project-wheel-card${expanded && active === index ? " is-active" : ""}`}
                  tabIndex={-1}
                  disabled={frozen || !pose.visible}
                  aria-hidden={!pose.visible}
                  aria-label={`View ${project.project_name}`}
                  aria-pressed={expanded && active === index}
                  onClick={() => selectProject(index)}
                  style={{
                    width: layout.cardWidth, height: layout.cardHeight,
                    marginLeft: -layout.cardWidth / 2, marginTop: -layout.cardHeight / 2,
                    transform: `${pose.transform} scale(${pose.scale})`, opacity: pose.opacity, zIndex: pose.zIndex,
                    pointerEvents: pose.visible ? "auto" : "none",
                  }}
                >
                  <span className="project-wheel-card-face">
                    <ProjectPhoto src={pictureUrl(project)} name={project.project_name} />
                    <span className="project-wheel-photo-caption"><span>{String(index + 1).padStart(2, "0")}</span>{project.project_name}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="project-wheel-center" style={{ opacity: 1 - motion.open }} aria-hidden="true"><UsacLockup width={140} className="project-wheel-logo" label={false} /><strong>PROJECTS</strong></div>
        </div>

        <nav className="project-wheel-index" aria-label="Project index">
          <button type="button" className="project-wheel-overview" disabled={frozen} aria-current={!expanded ? "page" : undefined} onClick={overview}><span className="project-wheel-index-number">00</span><span>Index</span></button>
          <ol>
            {projects.map((project, index) => (
              <li key={project.id}>
                <button
                  type="button"
                  disabled={frozen}
                  aria-current={expanded && active === index ? "true" : undefined}
                  aria-controls={`${id}-details`}
                  onClick={() => selectProject(index)}
                ><span className="project-wheel-index-number">{String(index + 1).padStart(2, "0")}</span><span>{project.project_name}</span></button>
              </li>
            ))}
          </ol>
        </nav>
      </div>

      <div className="project-wheel-footer">
        <button type="button" className="project-wheel-explore" disabled={frozen} onClick={expanded ? overview : () => selectProject(0)}>{expanded ? "↖ Overview" : "Scroll to explore"}</button>
        <div className="project-wheel-controls">
          <span className="project-wheel-announcement" aria-live="polite" aria-atomic="true">{expanded ? `${active + 1} of ${count}: ${selected.project_name}` : `${count} projects. Overview.`}</span>
          {counter && <span className="project-wheel-count" aria-hidden="true">{counter}</span>}
          {exportControl}
          <div className="project-wheel-stepper" role="group" aria-label="Browse projects">
            <button type="button" aria-label="Move carousel up" title="Previous (↑)" disabled={frozen} onClick={() => step(1)}><WheelChevron up /></button>
            <button type="button" aria-label="Move carousel down" title="Next (↓)" disabled={frozen} onClick={() => step(-1)}><WheelChevron /></button>
          </div>
        </div>
      </div>
    </section>
  );
}
