import { describe, expect, it } from "vitest";
import { projectWheelCounter, projectWheelDelta, projectWheelDistance, projectWheelEase, projectWheelIndex, projectWheelLayout, projectWheelPose, projectWheelSnap, projectWheelStop, projectWheelStopOf } from "./projectWheel";

describe("project wheel navigation and geometry", () => {
  it("supports backward navigation from the first project and loops both ways", () => {
    for (const count of [0, 1, 12, 40]) {
      expect(projectWheelIndex(-1, count)).toBe(Math.max(0, count - 1));
      expect(projectWheelIndex(count, count)).toBe(0);
      expect(projectWheelIndex(Number.NaN, count)).toBe(0);
      for (let index = 0; index < count; index++) {
        expect(projectWheelIndex(index + count * 3, count)).toBe(index);
        expect(projectWheelIndex(index - count * 3, count)).toBe(index);
      }
    }
  });

  it("fits the entire overview ring, including photo corners, inside narrow and short stages", () => {
    for (const [width, height] of [[300, 340], [560, 740], [800, 220]]) {
      for (const count of [1, 3, 12, 40]) {
        const layout = projectWheelLayout(width, height, count);
        const outside = Math.hypot(layout.ringRadius + layout.cardHeight * layout.ringScale / 2, layout.cardWidth * layout.ringScale / 2);
        expect(outside).toBeLessThan(Math.min(width, height) / 2);
        expect(layout.cardWidth).toBeLessThan(width);
        expect(layout.cardHeight).toBeLessThan(height);
      }
    }
  });

  it("leaves a gap between neighboring overview photos", () => {
    const layout = projectWheelLayout(970, 870, 12);
    const chord = 2 * layout.ringRadius * Math.sin(Math.PI / 12);
    const neighboringCorners = layout.ringScale * (layout.cardWidth * Math.cos(Math.PI / 12) + layout.cardHeight * Math.sin(Math.PI / 12));
    expect(neighboringCorners).toBeLessThan(chord);
    expect(layout.ringRadius).toBeGreaterThan(870 * 0.4);
    expect(projectWheelPose(0, 0, 1, 12, layout).scale).toBe(1);
  });

  it("includes overview between the first and last projects and reverses a single step", () => {
    for (const direction of [-1, 1]) {
      const opened = projectWheelStop(direction, 12);
      expect(opened.open).toBe(1);
      expect(projectWheelStop(projectWheelStopOf(opened, 12) - direction, 12).open).toBe(0);
    }
    expect(projectWheelStop(13, 12).open).toBe(0);
    expect(projectWheelStop(-13, 12).open).toBe(0);
  });

  it("can bring every project to the front at full size without exposing the back of the drum", () => {
    const count = 12;
    const layout = projectWheelLayout(600, 700, count);
    for (let selected = 0; selected < count; selected++) {
      const poses = Array.from({ length: count }, (_, index) => projectWheelPose(index, selected, 1, count, layout));
      expect(poses[selected].visible).toBe(true);
      expect(poses[selected].scale).toBe(1);
      expect(poses[selected].transform).toContain("rotateX(0deg)");
      expect(poses[selected].zIndex).toBe(Math.max(...poses.map((pose) => pose.zIndex)));
      expect(poses.filter((pose) => pose.visible).length).toBeLessThanOrEqual(3);
    }
  });

  it("keeps all overview photos visible and produces finite transforms during resize and drag", () => {
    for (const count of [0, 1, 12]) {
      const layout = projectWheelLayout(0, 0, count);
      for (const rotation of [-24, -0.5, 0, 0.5, 24]) {
        for (const open of [0, 0.5, 1]) {
          expect(projectWheelPose(0, rotation, open, count, layout).transform).not.toMatch(/NaN|Infinity/);
        }
      }
      for (let index = 0; index < count; index++) {
        expect(projectWheelPose(index, 0, 0, count, layout).visible).toBe(true);
      }
    }
  });

  it("normalizes mouse-wheel line and page deltas to the trackpad pixel unit", () => {
    expect(projectWheelDelta(48, 0, 600)).toBe(48);
    expect(projectWheelDelta(3, 1, 600)).toBe(48);
    expect(projectWheelDelta(-1, 2, 600)).toBe(-600);
  });

  it("takes the short route when selecting across the last/first boundary", () => {
    expect(projectWheelDistance(11, 0, 12)).toBe(-1);
    expect(projectWheelDistance(0, 11, 12)).toBe(1);
    for (let index = 0; index < 12; index++) {
      const distance = projectWheelDistance(index, 11.4, 12);
      expect(Math.abs(distance)).toBeLessThanOrEqual(6);
      expect(projectWheelIndex(11.4 + distance, 12)).toBe(index);
    }
  });

  it("keeps the first and last photos adjacent while crossing the loop boundary", () => {
    const layout = projectWheelLayout(600, 700, 12);
    expect(projectWheelPose(11, 0, 1, 12, layout).visible).toBe(true);
    expect(projectWheelPose(0, 11, 1, 12, layout).visible).toBe(true);
    for (const rotation of [-0.4, -0.6]) {
      expect(projectWheelPose(0, rotation, 1, 12, layout).visible).toBe(true);
      expect(projectWheelPose(11, rotation, 1, 12, layout).visible).toBe(true);
    }
  });

  it("follows motion equally at different refresh rates without overshooting", () => {
    const advance = (frames: number) => {
      let position = 0;
      for (let frame = 0; frame < frames; frame++) position = projectWheelEase(position, -3, 1000 / frames);
      return position;
    };
    expect(advance(60)).toBeCloseTo(advance(120), 6);
    expect(projectWheelEase(0, -1, 16)).toBeLessThan(0);
    expect(projectWheelEase(0, -1, 16)).toBeGreaterThan(-1);
    expect(projectWheelEase(1, 1, 16)).toBe(1);
  });

  it("advances on a single mouse notch, settles trackpad gestures, and opens the overview either way", () => {
    expect(projectWheelSnap(0.8, 1)).toBe(0);
    expect(projectWheelSnap(11.2, 11)).toBe(12);
    expect(projectWheelSnap(2.7, 0)).toBe(3);
    expect(projectWheelSnap(-2.7, 0)).toBe(-3);
    expect(projectWheelSnap(0.2, 0)).toBe(1);
    expect(projectWheelSnap(-0.2, 0)).toBe(-1);
  });
});

describe("project wheel position readout", () => {
  it("shows no count on the overview, whatever the wheel last pointed at", () => {
    expect(projectWheelCounter(false, 0, 12)).toBeNull();
    expect(projectWheelCounter(false, 7, 12)).toBeNull();
  });

  it("shows the padded position once a project is open, and returns to none on the overview", () => {
    expect(projectWheelCounter(true, 0, 12)).toBe("01 / 12");
    expect(projectWheelCounter(true, 1, 12)).toBe("02 / 12");
    expect(projectWheelCounter(true, 11, 12)).toBe("12 / 12");
    expect(projectWheelCounter(false, 11, 12)).toBeNull();
  });

  it("never reports a position outside the list", () => {
    expect(projectWheelCounter(true, 0, 0)).toBeNull();
    expect(projectWheelCounter(true, 40, 12)).toBe("12 / 12");
    expect(projectWheelCounter(true, -3, 12)).toBe("01 / 12");
  });
});