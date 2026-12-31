/**
 * Antimonkey's Ant Design presets.
 *
 * These are thin: they set the props that make an antd component behave the way
 * this app already behaved, and pass everything else through. No styling lives
 * here — the surface's own CSS class still owns the look, and the theme in
 * `src/shared/support/theme/antimonkeyTheme.ts` owns the rest.
 */
import type { ReactNode, Ref } from "react";
import { Button, Modal, Tooltip } from "antd";
import type { ButtonProps, ModalProps, TooltipProps } from "antd";

/**
 * A button whose geometry comes from its own class rather than from antd's
 * control height. `am-btn-bare` (see `styles/antd-bridge.css`) releases antd's
 * box model; `type="text"` keeps antd from painting a background or border over
 * the one the class draws. Everything behavioural — focus ring handling,
 * disabled, loading, keyboard activation — stays antd's.
 *
 * A `title` becomes an app-painted tooltip rather than the OS one, so every
 * migrated button gets the same hover treatment without its call site changing.
 *
 * Two shapes to avoid in the children, because antd rewrites them:
 *   - a Fragment, which antd wraps in a `<span>` of its own (that extra box
 *     breaks flex rules such as `margin-left: auto` on a trailing badge) —
 *     pass siblings instead;
 *   - the `icon` prop for a bare svg, which antd wraps in `.ant-btn-icon` —
 *     pass the svg as a child so rules written as `.thing > svg` still match.
 */
export function AmButton({
  className,
  ref,
  title,
  tooltipPlacement,
  ...rest
}: ButtonProps & { ref?: Ref<HTMLButtonElement>; tooltipPlacement?: TooltipProps["placement"] }) {
  const button = (
    <Button
      ref={ref}
      type="text"
      className={className ? `am-btn-bare ${className}` : "am-btn-bare"}
      {...rest}
    />
  );
  // `title` is consumed here rather than passed down, so the OS tooltip does not
  // also fire alongside the painted one.
  if (!title) return button;
  return (
    <AmTooltip title={title} placement={tooltipPlacement}>
      {button}
    </AmTooltip>
  );
}

/**
 * The app's tooltip. Hand-rolled controls used the native `title` attribute,
 * which the OS renders after about a second; this keeps the same content but
 * paints it in the app's own panel colours.
 */
export function AmTooltip({ children, ...rest }: TooltipProps & { children: ReactNode }) {
  return (
    <Tooltip mouseEnterDelay={0.35} mouseLeaveDelay={0} {...rest}>
      {children}
    </Tooltip>
  );
}

/**
 * A modal that behaves like the hand-rolled portals it replaces: no antd header
 * or footer (each surface draws its own), closes on Escape and on a backdrop
 * click, and unmounts when hidden — which is what `createPortal` behind a
 * conditional render did.
 *
 * Pass the surface's backdrop class through `classNames={{ mask }}` and keep
 * its panel div as the child. The bridge stylesheet makes antd's own wrapper
 * nodes transparent, and `width="auto"` leaves the panel class in sole charge
 * of the width — antd's default 520px box would otherwise sit wider than the
 * panel and push it off centre.
 */
export function AmModal({ children, ...rest }: ModalProps & { children?: ReactNode }) {
  return (
    <Modal
      open
      width="auto"
      footer={null}
      closable={false}
      centered
      destroyOnHidden
      maskClosable
      keyboard
      // The hand-rolled modals appeared instantly; antd's zoom/fade would be a
      // new behaviour, and naming no transition also keeps the panel off the
      // animation frame entirely.
      transitionName=""
      maskTransitionName=""
      {...rest}
    >
      {children}
    </Modal>
  );
}
