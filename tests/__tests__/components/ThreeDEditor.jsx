import { Made } from "@mat3ra/made";
import { act, fireEvent, screen } from "@testing-library/react";
import React from "react";
import * as THREE from "three";

import { ThreeDEditor } from "../../../src/components/ThreeDEditor";
import settings from "../../../src/settings";
import { getWaveInstance, MATERIAL_CONFIG, WAVE_SETTINGS } from "../../enums";
import {
    projectMeshToScreen,
    simulateAtomDrag,
    simulateClick,
    simulateMarqueeSelect,
    stubCanvasRect,
} from "../../helpers/editor";
import { clickToolbarButton, renderThreeDEditor } from "../../helpers/render";
import { SELECTORS } from "../../selectors";
import { HEIGHT, takeSnapshotAndAssertEqualityAsync, WIDTH } from "../../utils";

/** The edit surface (inspector + edit toolbar) renders only while interactive and in edit mode. */
function enterEditMode() {
    clickToolbarButton("Interactive");
    clickToolbarButton("3DEdit");
}

const isEditSurfaceShown = () => document.querySelector('[data-name="EditToolbar"]') !== null;

const getWave = (editorRef) => editorRef.current.WaveComponent.wave;

/** What the wave calls when its selection changes. */
function selectAtoms(editorRef, indices) {
    act(() => editorRef.current.handleSelectionChanged(indices));
}

/** What the wave calls when it commits an edit. */
function commitMaterial(editorRef, material, source) {
    act(() => editorRef.current.handleStructureModified(material, source));
}

const lastCallArguments = (mock) => mock.mock.calls[mock.mock.calls.length - 1];
const lastUpdatedMaterial = (onUpdate) => lastCallArguments(onUpdate)[0];

const getButton = (name) => screen.getByRole("button", { name });

function typeAndBlur(input, value) {
    fireEvent.change(input, { target: { value } });
    fireEvent.blur(input);
}

function getElementSymbol(material, atomIndex) {
    const element = material.basis.elements[atomIndex];
    return typeof element === "string" ? element : element.value;
}

/** Whether a transform-mode icon is drawn in the primary colour, i.e. that mode is active. */
const isModeIconHighlighted = (testId) =>
    screen.getByTestId(testId).getAttribute("class").includes("colorPrimary");

function shiftedMaterial(offset) {
    return new Made.Material({
        ...MATERIAL_CONFIG,
        basis: {
            ...MATERIAL_CONFIG.basis,
            coordinates: MATERIAL_CONFIG.basis.coordinates.map((coordinate) => ({
                ...coordinate,
                value: coordinate.value.map((axisValue) => axisValue + offset),
            })),
        },
    });
}

/**
 * Renders an editable editor in edit mode with its real, running wave ready for pointer gestures.
 * WaveComponent's own inner <div> is the canvas container, so it never gets the sized container's
 * clientWidth/clientHeight and the renderer is 0x0 in jsdom; size it and stub the canvas rect so
 * raycasting (pixel<->NDC math) behaves like a real browser.
 */
function renderEditorForGestures(props = {}) {
    const result = renderThreeDEditor(props);
    enterEditMode();
    const wave = getWave(result.editorRef);
    wave.renderer.setSize(WIDTH, HEIGHT);
    stubCanvasRect(wave);
    return { ...result, wave };
}

/** Drives the gizmo the way TransformControls does: drag, change, release. */
function dragGizmo(wave, moveSelectionPivot) {
    act(() => {
        wave.transformControls_.dragging = true;
        moveSelectionPivot(wave.selectionPivot_);
        wave.transformControls_.dispatchEvent({ type: "change" });
        wave.transformControls_.dispatchEvent({ type: "mouseUp" });
        wave.transformControls_.dragging = false;
    });
}

const sortedIndices = (atoms) => atoms.map((atom) => atom.userData.atomicIndex).sort();

test("toggleInteractive", () => {
    renderThreeDEditor({ editable: false });

    // assert view and export buttons are hidden
    expect(document.querySelector(SELECTORS.viewIconToolbar)).toBeNull();
    expect(document.querySelector(SELECTORS.exportIconToolbar)).toBeNull();

    clickToolbarButton("Interactive");

    // assert view and export buttons are visible
    expect(document.querySelector(SELECTORS.viewIconToolbar)).toBeInTheDocument();
    expect(document.querySelector(SELECTORS.exportIconToolbar)).toBeInTheDocument();
});

test("toggleView", () => {
    renderThreeDEditor({ editable: false });
    clickToolbarButton("Interactive");

    // assert toggle axes button is hidden
    expect(document.querySelector(SELECTORS.toggleAxesMenuItem)).toBeNull();

    clickToolbarButton("View");

    // assert toggle axes button is visible
    expect(document.querySelector(SELECTORS.toggleAxesMenuItem)).toBeInTheDocument();
});

test("preserve three.js editor changes", async () => {
    const { editorRef } = renderThreeDEditor();

    clickToolbarButton("Interactive");
    expect(
        document.querySelector(`button${SELECTORS.threeDEditorIconToolbar}`),
    ).toBeInTheDocument();

    clickToolbarButton("3DEdit");
    expect(isEditSurfaceShown()).toBe(true);

    commitMaterial(editorRef, shiftedMaterial(0.5));

    // Get updated instance of wave and compare it with snapshot
    const waveInstance = getWaveInstance(WAVE_SETTINGS, getWave(editorRef).structure);

    return takeSnapshotAndAssertEqualityAsync(
        waveInstance.renderer.getContext(),
        "preserveThreeJsEditorChanges",
    );
});

test("edit-mode hotkey from settings toggles edit mode", () => {
    const onEditModeChanged = jest.fn();
    // The document-level, capture-phase hotkey listener only fires for events whose
    // propagation path passes through `document`; renderThreeDEditor attaches the container.
    const { container } = renderThreeDEditor({ onEditModeChanged });

    // Enable interactive mode so hotkeys are processed
    clickToolbarButton("Interactive");
    expect(isEditSurfaceShown()).toBe(false);

    fireEvent.keyPress(container, { key: settings.hotKeysConfig.toggleEditMode });

    expect(isEditSurfaceShown()).toBe(true);
    expect(onEditModeChanged).toHaveBeenLastCalledWith(true);
});

test("ignores window postMessage events", () => {
    const onUpdate = jest.fn();
    renderThreeDEditor({ onUpdate });

    // The removed postMessage bridge (D-11) reflectively invoked whatever method a message
    // named. `handleStructureModified` is live, mutates editor state and notifies the host
    // through onUpdate - a faithful stand-in for what the bridge could reach.
    act(() => {
        window.dispatchEvent(
            new MessageEvent("message", {
                data: {
                    action: "handleStructureModified",
                    parameters: [new Made.Material(MATERIAL_CONFIG)],
                },
            }),
        );
    });

    expect(onUpdate).not.toHaveBeenCalled();
});

test("an echoed material prop with identical content does not wipe history or selection (D16)", () => {
    const onUpdate = jest.fn();
    const { editorRef, rerender } = renderThreeDEditor({ onUpdate });
    const rerenderWithMaterial = (material) =>
        rerender(<ThreeDEditor ref={editorRef} material={material} editable onUpdate={onUpdate} />);
    // The status bar names the selection, and renders while interactive.
    clickToolbarButton("Interactive");

    selectAtoms(editorRef, [1]);
    commitMaterial(editorRef, shiftedMaterial(0.1));

    expect(editorRef.current.canUndo()).toBe(true);
    expect(editorRef.current.canRedo()).toBe(false);
    expect(screen.getByText(/#1 selected/)).toBeInTheDocument();

    // A host that stores our own emitted material and passes it straight back as a prop (the
    // common "lift state up" pattern) must not have its own echo wipe what we just built.
    rerenderWithMaterial(lastUpdatedMaterial(onUpdate));

    expect(editorRef.current.canUndo()).toBe(true);
    expect(screen.getByText(/#1 selected/)).toBeInTheDocument();

    // A genuinely different material DOES reset.
    rerenderWithMaterial(new Made.Material(MATERIAL_CONFIG));

    expect(editorRef.current.canUndo()).toBe(false);
    expect(editorRef.current.canRedo()).toBe(false);
    expect(screen.queryByText(/selected/)).toBeNull();
});

test("coordinate field commits once on blur, not per keystroke (D18)", () => {
    const onUpdate = jest.fn();
    const { editorRef } = renderThreeDEditor({ onUpdate });
    enterEditMode();
    selectAtoms(editorRef, [1]);
    const xField = screen.getByLabelText("X");

    fireEvent.change(xField, { target: { value: "0." } });
    fireEvent.change(xField, { target: { value: "0.4" } });
    fireEvent.change(xField, { target: { value: "0.42" } });
    expect(onUpdate).not.toHaveBeenCalled();
    expect(xField).toHaveValue("0.42");

    fireEvent.blur(xField);

    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(lastUpdatedMaterial(onUpdate).basis.coordinates[1].value[0]).toBeCloseTo(0.42, 5);
    // The draft is cleared: the field shows the committed value again.
    expect(xField).toHaveValue((0.42).toFixed(settings.roundPrecision));
});

test("an unparseable coordinate draft is discarded on blur without committing", () => {
    const onUpdate = jest.fn();
    const { editorRef } = renderThreeDEditor({ onUpdate });
    enterEditMode();
    selectAtoms(editorRef, [1]);
    const xField = screen.getByLabelText("X");
    const committedValue = xField.value;

    typeAndBlur(xField, "-");

    expect(onUpdate).not.toHaveBeenCalled();
    expect(xField).toHaveValue(committedValue);
});

test("entering edit mode exits an active measurement mode, and vice versa (D20)", () => {
    const { container, editorRef } = renderThreeDEditor();
    clickToolbarButton("Interactive");
    const resetMeasurementsSpy = jest.spyOn(getWave(editorRef), "resetAllMeasurements");

    // Activate a measurement mode, then enter edit mode: it must be force-reset.
    fireEvent.keyPress(container, { key: settings.hotKeysConfig.toggleDistanceShown });
    clickToolbarButton("3DEdit");

    expect(isEditSurfaceShown()).toBe(true);
    expect(resetMeasurementsSpy).toHaveBeenCalled();

    // With edit mode active, activating a (previously inactive) measurement mode force-exits it.
    fireEvent.keyPress(container, { key: settings.hotKeysConfig.toggleAnglesShown });
    expect(isEditSurfaceShown()).toBe(false);
});

test("Add Atom places the new atom at the true cell center, not the component-wise diagonal (D22)", () => {
    // A non-orthogonal (monoclinic-like) lattice, where (a+b+c)/2 differs from (ax/2,by/2,cz/2).
    const skewedMaterial = new Made.Material({
        ...MATERIAL_CONFIG,
        lattice: {
            ...MATERIAL_CONFIG.lattice,
            a: 4,
            b: 4,
            c: 4,
            alpha: 90,
            beta: 60,
            gamma: 90,
        },
        basis: {
            ...MATERIAL_CONFIG.basis,
            elements: [{ id: 0, value: "Si" }],
            coordinates: [{ id: 0, value: [0, 0, 0] }],
        },
    });
    const onUpdate = jest.fn();
    renderThreeDEditor({ material: skewedMaterial, onUpdate });
    enterEditMode();

    fireEvent.click(getButton(/add atom/i));

    // The material stays in crystal (fractional) units, and (a+b+c)/2 - the true center in
    // Cartesian - is exactly fractional [0.5, 0.5, 0.5] for ANY lattice shape (u=v=w=0.5 by
    // definition), a convention-independent way to assert this.
    const addedCoordinate = lastUpdatedMaterial(onUpdate).getBasis().coordinatesAsArray[1];
    const { ax, ay, az, bx, by, bz, cx, cy, cz } = skewedMaterial.getLattice().unitCell;
    const trueCenterCartesian = [(ax + bx + cx) / 2, (ay + by + cy) / 2, (az + bz + cz) / 2];
    const diagonalCenterCartesian = [ax / 2, by / 2, cz / 2];

    addedCoordinate.forEach((component) => expect(component).toBeCloseTo(0.5, 5));
    expect(trueCenterCartesian).not.toEqual(diagonalCenterCartesian);
});

test("Add Atom offsets a new atom that would otherwise land on an existing one", () => {
    const onUpdate = jest.fn();
    renderThreeDEditor({ onUpdate });
    enterEditMode();

    fireEvent.click(getButton(/add atom/i)); // first click - lands on the true center
    fireEvent.click(getButton(/add atom/i)); // second click - same target would collide with the first

    const basis = lastUpdatedMaterial(onUpdate).getBasis();
    basis.toCartesian(); // OCCUPIED_TOLERANCE/OFFSET_STEP are Cartesian (Å); compare in the same space
    const [first, second] = basis.coordinatesAsArray.slice(-2);
    const distance = Math.sqrt(
        first.reduce((sum, value, idx) => sum + (value - second[idx]) ** 2, 0),
    );
    expect(distance).toBeGreaterThan(0.4);
});

test("Download exports the current edited material, not the pre-edit snapshot (D8)", () => {
    const onUpdate = jest.fn();
    const { editorRef } = renderThreeDEditor({ onUpdate });
    clickToolbarButton("Interactive");

    commitMaterial(editorRef, new Made.Material({ ...MATERIAL_CONFIG, name: "Edited Structure" }));

    const getAsPOSCARSpy = jest.spyOn(lastUpdatedMaterial(onUpdate), "getAsPOSCAR");
    clickToolbarButton("Export");
    fireEvent.click(document.getElementById("Download"));
    fireEvent.click(document.getElementById("POSCAR"));

    expect(getAsPOSCARSpy).toHaveBeenCalled();
});

test("Ctrl+Z / Ctrl+Shift+Z undo and redo while edit mode is active", () => {
    const { container, editorRef } = renderThreeDEditor();
    enterEditMode();

    commitMaterial(editorRef, new Made.Material({ ...MATERIAL_CONFIG, name: "Edited" }));
    expect(editorRef.current.canUndo()).toBe(true);

    fireEvent.keyDown(container, { key: "z", ctrlKey: true });
    expect(editorRef.current.canUndo()).toBe(false);
    expect(editorRef.current.canRedo()).toBe(true);

    fireEvent.keyDown(container, { key: "z", ctrlKey: true, shiftKey: true });
    expect(editorRef.current.canUndo()).toBe(true);
    expect(editorRef.current.canRedo()).toBe(false);
});

test("Delete key removes the selected atom while edit mode is active", () => {
    const onEditCommit = jest.fn();
    const { container, wave } = renderEditorForGestures({ onEditCommit });
    const atomCountBefore = wave.collectSelectableAtoms().length;

    const [, secondAtom] = wave.collectSelectableAtoms();
    act(() => {
        simulateClick(wave, secondAtom);
    });
    fireEvent.keyDown(container, { key: "Delete" });

    expect(onEditCommit).toHaveBeenCalledTimes(1);
    const [material, meta] = lastCallArguments(onEditCommit);
    expect(meta).toEqual({ source: "remove" });
    expect(material.basis.elements.length).toBe(atomCountBefore - 1);
});

test("onEditModeChanged fires with the new state on every toggle", () => {
    const onEditModeChanged = jest.fn();
    renderThreeDEditor({ onEditModeChanged });
    clickToolbarButton("Interactive");

    clickToolbarButton("3DEdit");
    expect(onEditModeChanged).toHaveBeenLastCalledWith(true);

    clickToolbarButton("3DEdit");
    expect(onEditModeChanged).toHaveBeenLastCalledWith(false);
});

test("canUndo/canRedo reflect the history pointer", () => {
    const { editorRef } = renderThreeDEditor();

    expect(editorRef.current.canUndo()).toBe(false);
    expect(editorRef.current.canRedo()).toBe(false);

    commitMaterial(editorRef, new Made.Material({ ...MATERIAL_CONFIG, name: "Edited" }));
    expect(editorRef.current.canUndo()).toBe(true);
    expect(editorRef.current.canRedo()).toBe(false);

    act(() => editorRef.current.undo());
    expect(editorRef.current.canUndo()).toBe(false);
    expect(editorRef.current.canRedo()).toBe(true);
});

test("undo()/redo() ref-API aliases work (spec §6.3 names these undo/redo, not handleUndo/handleRedo)", () => {
    const onEditCommit = jest.fn();
    const { editorRef } = renderThreeDEditor({ onEditCommit });

    commitMaterial(editorRef, new Made.Material({ ...MATERIAL_CONFIG, name: "Edited" }));
    expect(editorRef.current.canUndo()).toBe(true);

    act(() => editorRef.current.undo());
    expect(editorRef.current.canUndo()).toBe(false);
    expect(lastCallArguments(onEditCommit)[1]).toEqual({ source: "undo" });

    act(() => editorRef.current.redo());
    expect(editorRef.current.canUndo()).toBe(true);
    expect(editorRef.current.canRedo()).toBe(false);
    expect(lastCallArguments(onEditCommit)[1]).toEqual({ source: "redo" });
});

test("selecting an atom does not trigger a full viewer reload (D3/R17)", () => {
    const { editorRef } = renderThreeDEditor();
    // A reload ends in wave.rebuildScene(); a selection must not reach it.
    const rebuildSceneSpy = jest.spyOn(getWave(editorRef), "rebuildScene");

    selectAtoms(editorRef, [1]);

    expect(rebuildSceneSpy).not.toHaveBeenCalled();
});

describe("Parity: group rotate, clone, camera focus, element rename (old-editor parity)", () => {
    test("Rotate mode button is disabled below 2 selected atoms and enabled at 2+", () => {
        const { editorRef } = renderThreeDEditor();
        // The edit toolbar (and thus the Rotate button) only renders while both interactive and
        // edit mode are active - see renderViewerWithToolbars.
        enterEditMode();
        const findRotateButton = () => screen.getByTestId("RotateRightIcon").closest("button");

        expect(findRotateButton()).toBeDisabled();

        selectAtoms(editorRef, [0, 1]);
        expect(findRotateButton()).toBeEnabled();

        selectAtoms(editorRef, [0]);
        expect(findRotateButton()).toBeDisabled();
    });

    test("Dropping the selection below 2 atoms while rotate mode is active auto-reverts to translate", () => {
        const { editorRef } = renderThreeDEditor();
        enterEditMode();
        const setTransformModeSpy = jest.spyOn(getWave(editorRef), "setTransformMode");

        selectAtoms(editorRef, [0, 1]);
        fireEvent.click(getButton("rotate mode"));
        expect(isModeIconHighlighted("RotateRightIcon")).toBe(true);

        selectAtoms(editorRef, [0]);

        expect(isModeIconHighlighted("RotateRightIcon")).toBe(false);
        expect(isModeIconHighlighted("OpenWithIcon")).toBe(true);
        expect(setTransformModeSpy).toHaveBeenLastCalledWith("translate");

        // A group selection (or no selection at all) leaves an already-active translate mode
        // alone - only a rotate-mode selection drop below 2 forces a mode change.
        setTransformModeSpy.mockClear();
        selectAtoms(editorRef, []);
        expect(isModeIconHighlighted("OpenWithIcon")).toBe(true);
        expect(setTransformModeSpy).not.toHaveBeenCalled();
    });

    test("Clone and Focus toolbar actions delegate to the wave instance", () => {
        const { editorRef } = renderThreeDEditor();
        enterEditMode();
        const wave = getWave(editorRef);
        const cloneSpy = jest.spyOn(wave, "cloneSelectedAtoms");
        const focusSpy = jest.spyOn(wave, "focusCameraOnSelection");
        // Both buttons are disabled with nothing selected.
        selectAtoms(editorRef, [0]);

        fireEvent.click(getButton(/^clone selected atom/i));
        fireEvent.click(getButton(/^focus camera on selection/i));

        expect(cloneSpy).toHaveBeenCalledTimes(1);
        expect(focusSpy).toHaveBeenCalledTimes(1);
    });

    test("Element field commits a case-insensitive valid rename as a single history entry", () => {
        const onUpdate = jest.fn();
        const { editorRef } = renderThreeDEditor({ onUpdate });
        enterEditMode();
        selectAtoms(editorRef, [0]);
        const elementField = screen.getByLabelText("Element");

        fireEvent.change(elementField, { target: { value: "fe" } });
        expect(onUpdate).not.toHaveBeenCalled();
        expect(elementField).toHaveValue("fe");

        fireEvent.blur(elementField);

        expect(onUpdate).toHaveBeenCalledTimes(1);
        expect(elementField).toHaveValue("Fe");
        expect(getElementSymbol(lastUpdatedMaterial(onUpdate), 0)).toBe("Fe");
    });

    test("Element field reverts silently on an unrecognized element name", () => {
        const onUpdate = jest.fn();
        const { editorRef } = renderThreeDEditor({ onUpdate });
        enterEditMode();
        selectAtoms(editorRef, [0]);
        const elementField = screen.getByLabelText("Element");

        typeAndBlur(elementField, "Xx");

        expect(onUpdate).not.toHaveBeenCalled();
        expect(elementField).toHaveValue("Si");
    });

    test("Committing the element field with the same element already set is a no-op", () => {
        const onUpdate = jest.fn();
        const { editorRef } = renderThreeDEditor({ onUpdate });
        enterEditMode();
        // MATERIAL_CONFIG's atom 0 is already "Si".
        selectAtoms(editorRef, [0]);

        typeAndBlur(screen.getByLabelText("Element"), "Si");

        expect(onUpdate).not.toHaveBeenCalled();
    });

    test("Element rename is a no-op unless exactly one atom is selected", () => {
        const onUpdate = jest.fn();
        const { editorRef } = renderThreeDEditor({ onUpdate });
        enterEditMode();

        selectAtoms(editorRef, [0, 1]);
        // The field is not offered for a group...
        expect(screen.queryByLabelText("Element")).toBeNull();
        // ...and its handlers, which a draft can never reach for a group through the UI, still
        // refuse to commit one.
        act(() => {
            editorRef.current.handleElementDraftChange("Fe");
            editorRef.current.handleElementCommit();
        });

        expect(onUpdate).not.toHaveBeenCalled();
    });
});

// The tests above drive the editor through its toolbar and fields, or through the callbacks its
// wave calls, but never a real pointer gesture against the mounted wave's canvas, nor the full
// host round-trip a gizmo commit triggers (wave commit -> onStructureModified -> React setState ->
// _applyMaterialToViewer's own second setStructure()+rebuildScene()). That loop is where a real
// regression hid (rebuildScene() collapsing a multi-selection - see interactive_structure_editor.js's
// "host round-trip" tests). These drive the real, running wave with the mixin suite's helpers.
describe("Full-stack regression: pre-existing interactions survive through the real, mounted component", () => {
    test("A real click on an atom selects it end-to-end (mixin -> onSelectionChanged -> React state)", () => {
        const onSelectionChanged = jest.fn();
        const { wave } = renderEditorForGestures({ onSelectionChanged });

        const [firstAtom] = wave.collectSelectableAtoms();
        act(() => {
            simulateClick(wave, firstAtom);
        });

        expect(onSelectionChanged).toHaveBeenLastCalledWith([firstAtom.userData.atomicIndex]);
        expect(screen.getByText(`site ${firstAtom.userData.atomicIndex}`)).toBeInTheDocument();
    });

    test("A real click-and-drag move commits through the full host round-trip and updates the material", () => {
        const onUpdate = jest.fn();
        const { editorRef, wave } = renderEditorForGestures({ onUpdate });

        const [firstAtom] = wave.collectSelectableAtoms();
        let drag;
        act(() => {
            drag = simulateAtomDrag(wave, firstAtom, 40, 30);
        });
        const { startPosition, endPosition } = drag;

        expect(startPosition.equals(endPosition)).toBe(false);
        expect(onUpdate).toHaveBeenCalledTimes(1);
        expect(editorRef.current.canUndo()).toBe(true);

        const basis = lastUpdatedMaterial(onUpdate).getBasis();
        basis.toCartesian();
        const committed = basis.coordinatesAsArray[firstAtom.userData.atomicIndex];
        expect(committed[0]).toBeCloseTo(endPosition.x, 5);
        expect(committed[1]).toBeCloseTo(endPosition.y, 5);
        expect(committed[2]).toBeCloseTo(endPosition.z, 5);
    });

    test("Shift+click multi-select works end-to-end through the mounted component", () => {
        const onSelectionChanged = jest.fn();
        const { wave } = renderEditorForGestures({ onSelectionChanged });

        const [firstAtom, secondAtom] = wave.collectSelectableAtoms();
        const coords = projectMeshToScreen(wave, secondAtom);
        act(() => {
            simulateClick(wave, firstAtom);
            wave.handlePointerDownCapture_({
                clientX: coords.x,
                clientY: coords.y,
                shiftKey: true,
            });
            wave.handlePointerUpCapture_({ clientX: coords.x, clientY: coords.y, shiftKey: true });
        });

        expect(lastCallArguments(onSelectionChanged)[0].slice().sort()).toEqual(
            sortedIndices([firstAtom, secondAtom]),
        );
    });

    test("Marquee (click-and-drag on empty space) multi-select works end-to-end through the mounted component", () => {
        const onSelectionChanged = jest.fn();
        const { wave } = renderEditorForGestures({ onSelectionChanged });

        const atoms = wave.collectSelectableAtoms();
        const screenPoints = atoms.map((atom) => projectMeshToScreen(wave, atom));
        const margin = 60;
        const rectStart = {
            x: Math.min(...screenPoints.map((p) => p.x)) - margin,
            y: Math.min(...screenPoints.map((p) => p.y)) - margin,
        };
        const rectEnd = {
            x: Math.max(...screenPoints.map((p) => p.x)) + margin,
            y: Math.max(...screenPoints.map((p) => p.y)) + margin,
        };
        act(() => {
            simulateMarqueeSelect(wave, rectStart, rectEnd);
        });

        expect(lastCallArguments(onSelectionChanged)[0].slice().sort()).toEqual(
            sortedIndices(atoms),
        );
    });

    test("Group translate via the gizmo survives the REAL host round-trip - a second group translate still works", () => {
        const onEditCommit = jest.fn();
        const { wave } = renderEditorForGestures({ onEditCommit });

        const atoms = wave.collectSelectableAtoms();
        wave.setSelectedAtomMeshes(atoms);
        const starts = atoms.map((atom) => atom.position.clone());
        const translateOnce = () =>
            dragGizmo(wave, (pivot) => {
                pivot.position.x += 1;
            });

        translateOnce();
        // handleStructureModified's setState callback synchronously calls
        // _applyMaterialToViewer, which independently calls setStructure()+rebuildScene() AGAIN
        // on top of the mixin's own commit - this is the real host round-trip, not a simulation
        // of it.
        expect(onEditCommit).toHaveBeenCalledTimes(1);
        expect(wave.selectedMeshes_.length).toBe(atoms.length);
        expect(wave.transformControls_.object).toBe(wave.selectionPivot_);

        translateOnce();

        expect(onEditCommit).toHaveBeenCalledTimes(2);
        expect(wave.selectedMeshes_.length).toBe(atoms.length);
        const finalAtoms = wave.collectSelectableAtoms();
        starts.forEach((start, index) => {
            expect(finalAtoms[index].position.x - start.x).toBeCloseTo(2, 5);
        });
    });

    test("Group rotate via the gizmo survives the REAL host round-trip - a second group rotate still works (regression)", () => {
        const onEditCommit = jest.fn();
        const { wave } = renderEditorForGestures({ onEditCommit });

        const atoms = wave.collectSelectableAtoms();
        wave.setSelectedAtomMeshes(atoms);
        wave.setTransformMode("rotate");
        const rotateOnce = () =>
            dragGizmo(wave, (pivot) => {
                pivot.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 4);
            });

        rotateOnce();
        expect(onEditCommit).toHaveBeenCalledTimes(1);
        // This is exactly what rebuildScene()'s pre-fix bug broke: the host's own
        // onStructureModified round-trip (through real React state, not simulated) used to
        // collapse the selection to one atom, silently detaching the gizmo from the pivot and
        // making a second group rotate impossible.
        expect(wave.selectedMeshes_.length).toBe(atoms.length);
        expect(wave.transformControls_.object).toBe(wave.selectionPivot_);

        const beforeSecond = wave.collectSelectableAtoms().map((atom) => atom.position.clone());
        rotateOnce();
        const afterSecond = wave.collectSelectableAtoms().map((atom) => atom.position.clone());

        expect(onEditCommit).toHaveBeenCalledTimes(2);
        expect(wave.selectedMeshes_.length).toBe(atoms.length);
        beforeSecond.forEach((position, index) => {
            expect(position.distanceTo(afterSecond[index])).toBeGreaterThan(1e-3);
        });
    });

    test("Undo after a group move restores original positions and keeps the group selected", () => {
        const { editorRef, wave } = renderEditorForGestures();

        const atoms = wave.collectSelectableAtoms();
        wave.setSelectedAtomMeshes(atoms);
        const starts = atoms.map((atom) => atom.position.clone());

        dragGizmo(wave, (pivot) => {
            pivot.position.x += 1;
        });
        expect(editorRef.current.canUndo()).toBe(true);

        fireEvent.click(getButton("undo"));

        expect(editorRef.current.canUndo()).toBe(false);
        const restoredAtoms = wave.collectSelectableAtoms();
        starts.forEach((start, index) => {
            expect(restoredAtoms[index].position.distanceTo(start)).toBeLessThan(1e-6);
        });
    });

    test("Clone via the real toolbar handler, then a real click-drag on the clone, both commit correctly", () => {
        const onEditCommit = jest.fn();
        const { wave } = renderEditorForGestures({ onEditCommit });

        const initialCount = wave.collectSelectableAtoms().length;
        const [firstAtom] = wave.collectSelectableAtoms();
        // A real click, so React learns of the selection too and enables the Clone button.
        act(() => {
            simulateClick(wave, firstAtom);
        });

        fireEvent.click(getButton(/^clone selected atom/i));
        expect(onEditCommit).toHaveBeenCalledTimes(1);

        const atomsAfterClone = wave.collectSelectableAtoms();
        expect(atomsAfterClone.length).toBe(initialCount + 1);
        const clone = atomsAfterClone[atomsAfterClone.length - 1];
        expect(wave.selectedMeshes_).toEqual([clone]);

        let drag;
        act(() => {
            drag = simulateAtomDrag(wave, clone, 30, 20);
        });

        expect(drag.startPosition.equals(drag.endPosition)).toBe(false);
        expect(onEditCommit).toHaveBeenCalledTimes(2);
    });
});

describe("TB-persona review fixes (PR #204 round 1-2)", () => {
    test("onSelectionChanged prop fires with the current indices whenever the selection changes (spec §6.2)", () => {
        const onSelectionChanged = jest.fn();
        const { editorRef } = renderThreeDEditor({ onSelectionChanged });

        selectAtoms(editorRef, [1]);
        expect(onSelectionChanged).toHaveBeenLastCalledWith([1]);

        selectAtoms(editorRef, [0, 1]);
        expect(onSelectionChanged).toHaveBeenLastCalledWith([0, 1]);

        selectAtoms(editorRef, []);
        expect(onSelectionChanged).toHaveBeenLastCalledWith([]);
    });

    test("Undo across an atom-count change (Add Atom, then undo) clears the stale selection instead of leaving it pointing at a deleted atom", () => {
        // Full-stack regression for the same underlying bug the mixin-level test drives directly
        // against wave.rebuildScene(): this proves it end to end through the real
        // handleUndo -> _applyMaterialToViewer -> wave.setStructure()+rebuildScene() path.
        const onSelectionChanged = jest.fn();
        renderThreeDEditor({ onSelectionChanged });
        enterEditMode();

        fireEvent.click(getButton(/add atom/i));
        const [addedIndex] = lastCallArguments(onSelectionChanged)[0];
        expect(addedIndex).toBeGreaterThanOrEqual(0);

        fireEvent.click(getButton("undo"));

        expect(onSelectionChanged).toHaveBeenLastCalledWith([]);
        expect(document.querySelector('[data-name="SelectionInspectorEmpty"]')).toBeInTheDocument();
    });
});

describe("onEditCommit host callback (spec §6.2)", () => {
    function renderWithOnEditCommit() {
        const onEditCommit = jest.fn();
        const onUpdate = jest.fn();
        const result = renderThreeDEditor({ onEditCommit, onUpdate });
        enterEditMode();
        return { ...result, onEditCommit, onUpdate };
    }

    test("Fires alongside onUpdate, with {source: 'coordinate-input'}, for a typed coordinate edit", () => {
        const { editorRef, onEditCommit, onUpdate } = renderWithOnEditCommit();

        selectAtoms(editorRef, [1]);
        typeAndBlur(screen.getByLabelText("X"), "0.42");

        expect(onEditCommit).toHaveBeenCalledTimes(1);
        const [material, meta] = onEditCommit.mock.calls[0];
        expect(material).toBe(lastUpdatedMaterial(onUpdate));
        expect(meta).toEqual({ source: "coordinate-input" });
    });

    test("Fires with {source: 'element-input'} for a typed element rename", () => {
        const { editorRef, onEditCommit } = renderWithOnEditCommit();

        selectAtoms(editorRef, [0]);
        typeAndBlur(screen.getByLabelText("Element"), "fe");

        expect(onEditCommit).toHaveBeenCalledTimes(1);
        const [, meta] = onEditCommit.mock.calls[0];
        expect(meta).toEqual({ source: "element-input" });
    });

    test("Fires with {source: 'add'} for Add Atom, forwarded from the mixin's own source tag", () => {
        const { onEditCommit } = renderWithOnEditCommit();

        fireEvent.click(getButton(/add atom/i));

        expect(onEditCommit).toHaveBeenCalledTimes(1);
        const [, meta] = onEditCommit.mock.calls[0];
        expect(meta).toEqual({ source: "add" });
    });

    test("Fires with {source: 'undo'} / {source: 'redo'} for undo/redo, distinct from the edit's own source", () => {
        const { onEditCommit } = renderWithOnEditCommit();

        fireEvent.click(getButton(/add atom/i));
        expect(onEditCommit).toHaveBeenLastCalledWith(expect.anything(), { source: "add" });

        fireEvent.click(getButton("undo"));
        expect(onEditCommit).toHaveBeenLastCalledWith(expect.anything(), { source: "undo" });

        fireEvent.click(getButton("redo"));
        expect(onEditCommit).toHaveBeenLastCalledWith(expect.anything(), { source: "redo" });

        expect(onEditCommit).toHaveBeenCalledTimes(3);
    });

    test("Is not required - omitting the prop does not throw on commit", () => {
        const { editorRef } = renderThreeDEditor();

        // Called on the ref, not clicked: jsdom reports a throw from a DOM event listener
        // instead of propagating it, so a click could not fail this test.
        expect(() => act(() => editorRef.current.handleAddAtom())).not.toThrow();
    });
});
