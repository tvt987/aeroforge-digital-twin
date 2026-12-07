import { describe, expect, it } from 'vitest';
import { computeFabBayCutawayVisibility } from '../../scene/aeroforgeSceneBuilders';
import {
  createInitialGuidedTourState,
  getGuidedTourStopByIndex,
  GUIDED_TOUR_STOPS,
  jumpToGuidedTourStop,
  smootherStep01,
  stepGuidedTour,
  stepGuidedTourInPlace,
  toggleGuidedTour,
  type GuidedTourStopId,
} from '../guidedTourDirector';

describe('guidedTourDirector (Wave 19C Guided Cinematic Camera Tour)', () => {
  it('defines all 4 required smart-factory tour landmarks in exact cinematic order', () => {
    expect(GUIDED_TOUR_STOPS).toHaveLength(4);
    expect(GUIDED_TOUR_STOPS.map((s) => s.id)).toEqual([
      'engineer-console',
      'cnc-spindle',
      'laser-qc-conveyor',
      'factory-floor',
    ]);
    expect(GUIDED_TOUR_STOPS.map((s) => s.linkedPhase)).toEqual([
      'pre-check',
      'machining',
      'laser-qc',
      'sign-off',
    ]);

    for (const stop of GUIDED_TOUR_STOPS) {
      expect(stop.labelEn.length).toBeGreaterThan(4);
      expect(stop.labelVi.length).toBeGreaterThan(4);
      expect(stop.subtitleEn.length).toBeGreaterThan(10);
      expect(stop.subtitleVi.length).toBeGreaterThan(10);
      expect(stop.durationSec).toBeGreaterThanOrEqual(4.5);

      // Verify every camera pose sits comfortably away from its look target (> 1.8m)
      const dx = stop.position[0] - stop.target[0];
      const dy = stop.position[1] - stop.target[1];
      const dz = stop.position[2] - stop.target[2];
      const dist = Math.hypot(dx, dy, dz);
      expect(dist).toBeGreaterThan(1.8);
    }
  });

  it('evaluates C2 quintic smootherStep01 monotonically within [0, 1]', () => {
    expect(smootherStep01(-0.5)).toBe(0);
    expect(smootherStep01(0)).toBe(0);
    expect(smootherStep01(0.5)).toBeCloseTo(0.5, 6);
    expect(smootherStep01(1)).toBe(1);
    expect(smootherStep01(1.8)).toBe(1);

    let prev = 0;
    for (let i = 1; i <= 20; i += 1) {
      const cur = smootherStep01(i / 20);
      expect(cur).toBeGreaterThanOrEqual(prev);
      prev = cur;
    }
  });

  it('starts inactive by default and toggles cleanly from the current camera pose', () => {
    const initial = createInitialGuidedTourState();
    expect(initial.active).toBe(false);
    expect(initial.stopIndex).toBe(0);

    const started = toggleGuidedTour(initial, {
      currentPos: [4.2, 5.1, 9.8],
      currentLook: [0.1, 1.1, 0.5],
    });
    expect(started.active).toBe(true);
    expect(started.stopIndex).toBe(0);
    expect(started.fromPos).toEqual([4.2, 5.1, 9.8]);
    expect(started.fromLook).toEqual([0.1, 1.1, 0.5]);

    const stopped = toggleGuidedTour(started);
    expect(stopped.active).toBe(false);
  });

  it('glides smoothly across all 4 landmarks and increments cycleCount on loop', () => {
    let state = toggleGuidedTour(createInitialGuidedTourState(false), {
      currentPos: [3.65, 5.05, 10.25],
      currentLook: [-0.05, 1.08, 0.65],
    });
    const visited: GuidedTourStopId[] = [getGuidedTourStopByIndex(state.stopIndex).id];

    // Step 24 seconds at 0.05s increments (total loop = 5.5 + 5.5 + 5.5 + 6.0 = 22.5s)
    for (let i = 0; i < 480; i += 1) {
      const res = stepGuidedTour(state, 0.05);
      state = res.state;
      if (res.stopChanged) {
        visited.push(res.activeStop.id);
      }
      // Every coordinate must remain finite at all frames
      expect(state.pos.every(Number.isFinite)).toBe(true);
      expect(state.look.every(Number.isFinite)).toBe(true);
    }

    expect(visited).toEqual([
      'engineer-console',
      'cnc-spindle',
      'laser-qc-conveyor',
      'factory-floor',
      'engineer-console',
    ]);
    expect(state.cycleCount).toBe(1);
  });

  it('supports jumping directly to a named stop and converging toward its target', () => {
    let state = jumpToGuidedTourStop(createInitialGuidedTourState(false), 'laser-qc-conveyor');
    expect(state.active).toBe(true);
    expect(getGuidedTourStopByIndex(state.stopIndex).id).toBe('laser-qc-conveyor');

    const targetStop = getGuidedTourStopByIndex(state.stopIndex);
    for (let i = 0; i < 40; i += 1) {
      state = stepGuidedTour(state, 0.05).state;
    }

    // After 2.0s (> 1.4s transition), look target must match the Laser QC stop target
    expect(state.look[0]).toBeCloseTo(targetStop.target[0], 3);
    expect(state.look[1]).toBeCloseTo(targetStop.target[1], 3);
    expect(state.look[2]).toBeCloseTo(targetStop.target[2], 3);
  });

  it('clamps invalid and oversized dt values safely without skipping stops', () => {
    const state = toggleGuidedTour(createInitialGuidedTourState(false), { forceActive: true });
    expect(stepGuidedTourInPlace(state, 0).stopChanged).toBe(false);
    expect(stepGuidedTourInPlace(state, -2.0).stopChanged).toBe(false);
    expect(stepGuidedTourInPlace(state, Number.NaN).stopChanged).toBe(false);
    expect(state.totalElapsedSec).toBe(0);

    // 10-second stall clamps to 0.05s max
    const stalled = stepGuidedTourInPlace(state, 10.0);
    expect(stalled.stopChanged).toBe(false);
    expect(state.totalElapsedSec).toBeCloseTo(0.05, 6);
  });

  it('hides near bay walls & overhead crane cleanly during 360 deg orbit & top-down views', () => {
    // Default hero bay arrival keeps all 3 walls + overhead crane visible
    const hero = computeFabBayCutawayVisibility(3.65, 5.05, 10.25);
    expect(hero).toEqual({
      showBackWall: true,
      showLeftWall: true,
      showRightWall: true,
      showOverheadRig: true,
    });

    // Orbiting right past right concrete wall (x=+7.6) hides right wing while keeping left & back solid
    const rightSide = computeFabBayCutawayVisibility(9.5, 4.2, 1.5);
    expect(rightSide.showRightWall).toBe(false);
    expect(rightSide.showLeftWall).toBe(true);
    expect(rightSide.showBackWall).toBe(true);

    // Orbiting left past left concrete wall (x=-7.6) hides left wing while keeping right & back solid
    const leftSide = computeFabBayCutawayVisibility(-9.5, 4.2, 1.5);
    expect(leftSide.showLeftWall).toBe(false);
    expect(leftSide.showRightWall).toBe(true);
    expect(leftSide.showBackWall).toBe(true);

    // Orbiting behind rear concrete wall & mezzanine (z=-4.35) hides back wall & overhead crane girder cleanly
    const rearSide = computeFabBayCutawayVisibility(0.0, 4.0, -8.5);
    expect(rearSide.showBackWall).toBe(false);
    expect(rearSide.showOverheadRig).toBe(false);
    expect(rearSide.showLeftWall).toBe(true);
    expect(rearSide.showRightWall).toBe(true);

    // Top CAD view (y=13.6) hides overhead bridge crane & high-bay housings
    const topCad = computeFabBayCutawayVisibility(0.1, 13.6, 2.2);
    expect(topCad.showOverheadRig).toBe(false);
    expect(topCad.showBackWall).toBe(true);
  });
});
