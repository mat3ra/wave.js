import { Made } from "@mat3ra/made";
import { act } from "@testing-library/react";
import React from "react";

import { WaveComponent } from "../../../src/components/WaveComponent";
import { Wave } from "../../../src/wave";
import { MATERIAL_CONFIG, WAVE_SETTINGS } from "../../enums";
import { renderInSizedContainer } from "../../helpers/render";

const material = new Made.Material(MATERIAL_CONFIG);
const baseCell = material.getLattice().unitCell;

function renderWaveComponent() {
    const waveComponentRef = React.createRef();
    const result = renderInSizedContainer(
        <WaveComponent
            ref={waveComponentRef}
            cell={baseCell}
            structure={material}
            settings={WAVE_SETTINGS}
            boundaryConditions={{}}
            isConventionalCellShown={false}
            isDrawBondsEnabled={false}
            isViewAdjustable
            triggerHandleResize={false}
        />,
    );
    return { ...result, waveComponentRef };
}

function createWaveComponentInstance(cell) {
    return new WaveComponent({
        cell,
        structure: material,
        settings: WAVE_SETTINGS,
        boundaryConditions: {},
        isConventionalCellShown: false,
        isDrawBondsEnabled: false,
        isViewAdjustable: true,
        triggerHandleResize: false,
    });
}

test("does not re-adjust the camera for sub-tolerance cell noise", () => {
    // Real-world reconstruction-noise values (~1e-7) observed after a scene-vertex round trip.
    const cellA = { ...baseCell, ax: 3.348920236434424 };
    const cellB = { ...baseCell, ax: 3.348920345306396 };

    const instance = createWaveComponentInstance(cellA);

    expect(instance.shouldViewerAdjust({ cell: cellB })).toBe(false);
});

test("re-adjusts on a genuine cell change", () => {
    const cellA = baseCell;
    // A genuinely different lattice: differences on the order of 0.1 Angstrom or more.
    const cellB = { ...baseCell, ax: baseCell.ax + 0.5 };

    const instance = createWaveComponentInstance(cellA);

    expect(instance.shouldViewerAdjust({ cell: cellB })).toBe(true);
});

test("re-adjusts on a units mismatch even when numeric fields are identical", () => {
    const cellA = { ...baseCell, units: "crystal" };
    const cellB = { ...baseCell, units: "cartesian" };

    const instance = createWaveComponentInstance(cellA);

    expect(instance.shouldViewerAdjust({ cell: cellB })).toBe(true);
});

afterEach(() => jest.restoreAllMocks());

test("unmounting disposes the wave instance (D15)", () => {
    const { unmount } = renderWaveComponent();
    const disposeSpy = jest.spyOn(Wave.prototype, "dispose");

    unmount();

    expect(disposeSpy).toHaveBeenCalledTimes(1);
});

test("re-initializing the viewer disposes the previous wave instance first (D15)", () => {
    const { container, waveComponentRef } = renderWaveComponent();
    const originalCanvas = container.querySelector("canvas");
    const disposeSpy = jest.spyOn(Wave.prototype, "dispose");

    // initViewer is what the editor's Reset View calls on this component.
    act(() => waveComponentRef.current.initViewer());

    expect(disposeSpy).toHaveBeenCalledTimes(1);
    // A new wave renders into a new canvas.
    expect(container.querySelector("canvas")).not.toBe(originalCanvas);
});
