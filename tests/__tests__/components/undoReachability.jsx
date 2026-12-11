import { Made } from "@mat3ra/made";
import { act, fireEvent, render } from "@testing-library/react";
import React from "react";

import StatusBar from "../../../src/components/StatusBar";
import settings from "../../../src/settings";
import { describeEditCommit, EDIT_HINT_TIMEOUT_MS } from "../../../src/utils/editActions";
import { MATERIAL_CONFIG } from "../../enums";
import { clickToolbarButton, renderThreeDEditor } from "../../helpers/render";

describe("describeEditCommit", () => {
    it("names each kind of commit in the past tense", () => {
        expect(describeEditCommit("drag")).toContain("Moved atom");
        expect(describeEditCommit("add")).toContain("Added atom");
        expect(describeEditCommit("remove")).toContain("Removed atom");
        expect(describeEditCommit("clone")).toContain("Cloned atoms");
        expect(describeEditCommit("element-input")).toContain("Changed element");
        expect(describeEditCommit("coordinate-input")).toContain("Set coordinate");
    });

    it("tells the user how to take an edit back", () => {
        expect(describeEditCommit("drag")).toMatch(/(Ctrl|Cmd) \+ Z to undo$/);
    });

    it("does not offer undo to someone who just pressed undo", () => {
        expect(describeEditCommit("undo")).toBe("Undone");
        expect(describeEditCommit("redo")).toBe("Redone");
    });

    it("returns null for a source it does not recognise, rather than a broken string", () => {
        expect(describeEditCommit(undefined)).toBe(null);
        expect(describeEditCommit("wat")).toBe(null);
    });
});

describe("StatusBar last-action hint", () => {
    it("shows the hint in the live region", () => {
        const { container } = render(<StatusBar lastActionHint="Moved atom · Ctrl + Z to undo" />);
        const hint = container.querySelector('[data-name="StatusBarHint"]');
        expect(hint).toBeInTheDocument();
        expect(hint).toHaveTextContent("to undo");
        // Inside the aria-live region, so it is announced rather than only seen.
        expect(container.querySelector('[data-name="StatusBarLive"]')).toHaveAttribute(
            "aria-live",
            "polite",
        );
    });

    it("renders no hint slot when there is nothing to report", () => {
        const { container } = render(<StatusBar />);
        expect(container.querySelector('[data-name="StatusBarHint"]')).not.toBeInTheDocument();
    });
});

describe("Undo reachability outside edit mode (F6)", () => {
    const renderEditor = (props = {}) => {
        const material = new Made.Material(MATERIAL_CONFIG);
        // eslint-disable-next-line react/jsx-props-no-spreading
        const rendered = renderThreeDEditor({ material, ...props });
        clickToolbarButton("Interactive");
        return { ...rendered, material };
    };

    /** Pushes a real history entry through the callback the wave calls on a committed drag. */
    const commitAnEdit = ({ editorRef, material }) => {
        act(() => {
            editorRef.current.handleStructureModified(material.clone(), "drag");
        });
    };

    /** Dispatches a real keydown; returns false when the editor called preventDefault. */
    const pressKey = (container, key, modifiers = {}) =>
        fireEvent.keyDown(container, {
            key,
            ctrlKey: false,
            metaKey: false,
            shiftKey: false,
            ...modifiers,
        });

    const findToolbarButton = (name) => document.querySelector(`button[data-name="${name}"]`);

    it("offers no undo/redo buttons before anything has been edited", () => {
        renderEditor();
        expect(findToolbarButton("Undo")).not.toBeInTheDocument();
        expect(findToolbarButton("Redo")).not.toBeInTheDocument();
    });

    it("surfaces undo in the main toolbar once history exists, without entering edit mode", () => {
        const rendered = renderEditor();
        commitAnEdit(rendered);
        expect(rendered.editorRef.current.canUndo()).toBe(true);
        expect(document.querySelector('[data-name="ModePill-edit"]')).not.toBeInTheDocument();
        expect(findToolbarButton("Undo")).toBeInTheDocument();
    });

    it("marks redo disabled while there is nothing ahead in the stack", () => {
        const rendered = renderEditor();
        commitAnEdit(rendered);
        expect(findToolbarButton("Redo")).toBeDisabled();
    });

    it("handles the undo hotkey outside edit mode", () => {
        const rendered = renderEditor();
        const editor = rendered.editorRef.current;
        commitAnEdit(rendered);
        expect(editor.canUndo()).toBe(true);
        expect(editor.canRedo()).toBe(false);

        const isNotPrevented = pressKey(
            rendered.container,
            settings.editorKeysConfig.undo.keys[0],
            {
                ctrlKey: true,
            },
        );

        expect(editor.canUndo()).toBe(false);
        expect(editor.canRedo()).toBe(true);
        expect(isNotPrevented).toBe(false);
    });

    it("leaves the key to the host when our own history is empty", () => {
        // Ungating undo must not mean swallowing a key an embedding host wants for its own undo.
        const { container } = renderEditor();
        const isNotPrevented = pressKey(container, settings.editorKeysConfig.undo.keys[0], {
            ctrlKey: true,
        });
        expect(isNotPrevented).toBe(true);
    });

    it("keeps Delete gated on edit mode, where a selection exists to remove", () => {
        const onUpdate = jest.fn();
        const { container, editorRef } = renderEditor({ onUpdate });
        // Selected in the wave, which owns the selection Delete acts on.
        const { wave } = editorRef.current.WaveComponent;
        act(() => {
            wave.setSelectedAtomMesh(wave.collectSelectableAtoms()[0]);
        });

        pressKey(container, "Delete");

        // Any committed edit reaches the host and the history; neither happened.
        expect(onUpdate).not.toHaveBeenCalled();
        expect(editorRef.current.canUndo()).toBe(false);
    });

    it("records a hint describing the commit, and clears the timer on unmount", () => {
        const setTimeoutSpy = jest.spyOn(global, "setTimeout");
        const clearTimeoutSpy = jest.spyOn(global, "clearTimeout");
        try {
            const rendered = renderEditor();
            commitAnEdit(rendered);
            expect(document.querySelector('[data-name="StatusBarHint"]')).toHaveTextContent(
                "Moved atom",
            );

            // An uncleared timeout calling setState after unmount is the S-2 defect class.
            const hintTimerCallIndex = setTimeoutSpy.mock.calls.findIndex(
                ([, delay]) => delay === EDIT_HINT_TIMEOUT_MS,
            );
            expect(hintTimerCallIndex).toBeGreaterThanOrEqual(0);
            const hintTimerId = setTimeoutSpy.mock.results[hintTimerCallIndex].value;

            rendered.unmount();

            expect(clearTimeoutSpy).toHaveBeenCalledWith(hintTimerId);
        } finally {
            setTimeoutSpy.mockRestore();
            clearTimeoutSpy.mockRestore();
        }
    });
});
