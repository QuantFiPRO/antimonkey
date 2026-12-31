import { Vector3 } from "three";

export function validateBookRings({
  controller, drive, binding, gltf, need, physics, spreads,
}) {
  // Binder rings versus printed punch holes. Each ring must pass inside its
  // hole (hole radius less wire radius) on both resting print surfaces at every
  // settled spread, and on the exported turning morphs throughout one-sheet
  // and multi-sheet turns. Positions come from UV-located grid samples.
  const ringNodes = binding ? binding.ringDepths.map((_, index) => gltf.scene.getObjectByName(`Binder_Ring_${index + 1}`)) : [];
  need(binding && ringNodes.every(Boolean), 'Binder rings are missing from the V7 model.');
  const rings = ringNodes.map(node => {
    const centre = new Vector3(0, node.userData.centre_z, -node.userData.depth);
    let geometryError = 0;
    const point = new Vector3();
    for (let i = 0; i < node.geometry.attributes.position.count; i++) {
      node.getVertexPosition(i, point).applyMatrix4(node.matrixWorld);
      const radial = Math.hypot(point.x - centre.x, point.y - centre.y) - binding.ringRadius;
      geometryError = Math.max(geometryError, Math.abs(Math.hypot(radial, point.z - centre.z) - binding.wireRadius));
    }
    need(geometryError < .0015, `${node.name} geometry does not match its configured radius/wire.`);
    return { name: node.name, depth: node.userData.depth, centre, geometryError };
  });
  const gridSampler = mesh => {
    const uv = mesh.geometry.attributes.uv, us = new Map(), vs = new Map(), lookup = new Map();
    for (let i = 0; i < uv.count; i++) {
      const u = Math.round(uv.getX(i) * 1e6), v = Math.round(uv.getY(i) * 1e6);
      us.set(u, uv.getX(i)); vs.set(v, uv.getY(i)); if (!lookup.has(`${u}:${v}`)) lookup.set(`${u}:${v}`, i);
    }
    const columns = [...us.entries()].sort((a, b) => a[1] - b[1]), rows = [...vs.entries()].sort((a, b) => a[1] - b[1]);
    const bracket = (list, value) => { let i = list.findIndex(entry => entry[1] > value); if (i <= 0) i = Math.max(1, i === -1 ? list.length - 1 : 1); return [list[i - 1], list[i]]; };
    return (u, v) => {
      const [u0, u1] = bracket(columns, u), [v0, v1] = bracket(rows, v);
      const tu = (u - u0[1]) / (u1[1] - u0[1]), tv = (v - v0[1]) / (v1[1] - v0[1]);
      const at = (cu, cv) => { const index = lookup.get(`${cu[0]}:${cv[0]}`); need(index !== undefined, `${mesh.name} has no regular print grid.`); return mesh.getVertexPosition(index, new Vector3()).applyMatrix4(mesh.matrixWorld); };
      return at(u0, v0).lerp(at(u1, v0), tu).lerp(at(u0, v1).lerp(at(u1, v1), tu), tv);
    };
  };
  const holeU = binding.holeInset / physics.pageWidth;
  const holeV = depth => .5 - depth / physics.pageHeight;
  const ringClearance = (point, ring) => Math.hypot(Math.hypot(point.x - ring.centre.x, point.y - ring.centre.y) - binding.ringRadius, point.z - ring.centre.z);
  const allowance = binding.holeRadius - binding.wireRadius;
  const surfaceMesh = name => { let found; gltf.scene.getObjectByName(name).traverse(node => { if (!found && node.isMesh) found = node; }); return found; };
  const samplers = Object.fromEntries(['Page_Surface_Left', 'Page_Surface_Right', 'Turning_Sheet_Front', 'Turning_Sheet_Back'].map(name => [name, gridSampler(surfaceMesh(name))]));
  let restingRingDeviation = 0, turningRingDeviation = 0;
  const ringSettled = [];
  for (let destination = 0; destination < spreads.length; destination++) {
    controller.navigate(destination); drive(physics.durationSeconds * spreads.length + .001); gltf.scene.updateMatrixWorld(true);
    for (const ring of rings) {
      const left = ringClearance(samplers.Page_Surface_Left(1 - holeU, holeV(ring.depth)), ring);
      const right = ringClearance(samplers.Page_Surface_Right(holeU, holeV(ring.depth)), ring);
      restingRingDeviation = Math.max(restingRingDeviation, left, right);
    }
    ringSettled.push(destination);
  }
  need(restingRingDeviation < allowance, `A binder ring misses its punched hole on a resting page by ${restingRingDeviation}.`);
  const ringTurns = [];
  for (const [source, destination] of [[0, 1], [1, 0], [0, spreads.length - 1], [spreads.length - 1, 0], [5, 7]]) {
    controller.navigate(source); drive(physics.durationSeconds * spreads.length + .001);
    controller.navigate(destination);
    let maximum = 0;
    for (let step = 0; step <= 60; step++) {
      if (step) controller.update(physics.durationSeconds / 60);
      if (!controller.state.frame().active) break;
      gltf.scene.updateMatrixWorld(true);
      for (const ring of rings) {
        maximum = Math.max(maximum, ringClearance(samplers.Turning_Sheet_Front(holeU, holeV(ring.depth)), ring), ringClearance(samplers.Turning_Sheet_Back(1 - holeU, holeV(ring.depth)), ring));
      }
    }
    drive(physics.durationSeconds + .001);
    turningRingDeviation = Math.max(turningRingDeviation, maximum);
    ringTurns.push({ source, destination, packetSheets: Math.abs(destination - source), maximumHoleToWireCentre: maximum });
  }
  need(turningRingDeviation < allowance, `A binder ring leaves its punched hole during a turn by ${turningRingDeviation}.`);
  return { rings: rings.map(({ name, depth, geometryError }) => ({ name, depth, geometryError })), allowance, restingRingDeviation, turningRingDeviation, settledSpreads: ringSettled.length, turns: ringTurns,
    method: 'Hole centres located by bilinear UV interpolation on the exported print grids, measured to the ring wire centreline in the ring plane.' };
}
