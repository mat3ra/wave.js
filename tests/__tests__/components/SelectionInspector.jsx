import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";

import EditToolbar from "../../../src/components/EditToolbar";
import SelectionInspector, { getUnitsCaption } from "../../../src/components/SelectionInspector";

// SquareIconButton names each button after its tooltip title (lower-cased), so the accessible
// name is the title as the DOM carries it.
const findToolButton = (titleFragment) =>
    screen.getByRole("button", { name: new RegExp(titleFragment, "i") });

const inputValues = (container) =>
    Array.from(container.querySelectorAll("input"), (input) => input.value);

describe("EditToolbar", () => {
    it("renders the tools as icons, with no text fields among them", () => {
        const { container } = render(<EditToolbar />);
        expect(container.querySelector('[data-name="EditToolbar"]')).toBeInTheDocument();
        // The whole point of the split: the tool strip carries verbs, not data entry (F1).
        expect(container.querySelectorAll("input")).toHaveLength(0);
    });

    it("disables clone, delete and focus without a selection", () => {
        render(<EditToolbar selectedCount={0} />);
        expect(findToolButton("Clone")).toBeDisabled();
        expect(findToolButton("Delete")).toBeDisabled();
        expect(findToolButton("Focus")).toBeDisabled();
    });

    it("keeps rotate disabled below two atoms, since spinning one sphere changes nothing (D4)", () => {
        const { unmount } = render(<EditToolbar selectedCount={1} />);
        expect(findToolButton("Rotate")).toBeDisabled();
        unmount();
        render(<EditToolbar selectedCount={2} />);
        expect(findToolButton("Rotate")).toBeEnabled();
    });

    it("says how many atoms a group action will affect", () => {
        const { unmount } = render(<EditToolbar selectedCount={3} />);
        expect(findToolButton("Clone 3 Selected Atoms")).toBeInTheDocument();
        unmount();
        render(<EditToolbar selectedCount={1} />);
        expect(findToolButton("Clone Selected Atom")).toBeInTheDocument();
    });

    it("names the element the Add button will insert", () => {
        render(<EditToolbar defaultElement="Ge" />);
        expect(findToolButton("Add Atom \\(Ge\\)")).toBeInTheDocument();
    });

    it("follows canUndo/canRedo", () => {
        render(<EditToolbar canUndo canRedo={false} />);
        expect(findToolButton("Undo")).toBeEnabled();
        expect(findToolButton("Redo")).toBeDisabled();
    });

    it("reports the mode it was asked to switch to", () => {
        const modes = [];
        render(<EditToolbar selectedCount={2} onSetTransformMode={(mode) => modes.push(mode)} />);
        fireEvent.click(findToolButton("Rotate Mode"));
        expect(modes).toEqual(["rotate"]);
    });
});

describe("getUnitsCaption", () => {
    it("matches the caption the edit panel used to show", () => {
        expect(getUnitsCaption("cartesian")).toBe("cartesian, Å");
        expect(getUnitsCaption("crystal")).toBe("crystal");
        expect(getUnitsCaption(undefined)).toBe("crystal");
    });
});

describe("SelectionInspector", () => {
    it("teaches how to select when nothing is selected, instead of rendering nothing", () => {
        const { container } = render(<SelectionInspector selectedAtomIndices={[]} />);
        expect(
            container.querySelector('[data-name="SelectionInspectorEmpty"]'),
        ).toBeInTheDocument();
        // The selection modifiers appear in no other UI.
        expect(container).toHaveTextContent("Shift-click");
        expect(container).toHaveTextContent("marquee");
    });

    it("summarizes a group rather than showing one atom's coordinates", () => {
        const { container } = render(<SelectionInspector selectedAtomIndices={[1, 2, 4]} />);
        expect(
            container.querySelector('[data-name="SelectionInspectorGroup"]'),
        ).toBeInTheDocument();
        expect(container).toHaveTextContent("3 atoms selected");
        expect(container.querySelectorAll("input")).toHaveLength(0);
    });

    it("shows element, site index and coordinates for a single atom", () => {
        const { container } = render(
            <SelectionInspector
                selectedAtomIndices={[12]}
                selectedElement="Si"
                selectedCoordinates={[-0.083, 0.25, 0.125]}
            />,
        );
        expect(container).toHaveTextContent("site 12");
        const values = inputValues(container);
        expect(values).toContain("Si");
        expect(values).toContain("-0.083");
        expect(values).toContain("0.250");
    });

    it("always says what the material actually stores", () => {
        const { container } = render(
            <SelectionInspector selectedAtomIndices={[0]} materialUnits="cartesian" />,
        );
        expect(container).toHaveTextContent("Stored as cartesian, Å");
    });

    it("edits in the material's own units", () => {
        const { container } = render(
            <SelectionInspector
                selectedAtomIndices={[0]}
                materialUnits="crystal"
                displayUnits="crystal"
                selectedCoordinates={[0.25, 0.25, 0.25]}
            />,
        );
        const coordinateFields = Array.from(container.querySelectorAll("input")).filter(
            (input) => input.value === "0.250",
        );
        expect(coordinateFields).toHaveLength(3);
        expect(coordinateFields.map((input) => input.disabled)).toEqual([false, false, false]);
        expect(
            container.querySelector('[data-name="SelectionInspectorReadOnlyNote"]'),
        ).not.toBeInTheDocument();
    });

    it("shows converted values read-only when displaying a non-native unit, and says why", () => {
        const { container } = render(
            <SelectionInspector
                selectedAtomIndices={[0]}
                materialUnits="crystal"
                displayUnits="cartesian"
                selectedCoordinates={[0.25, 0.25, 0.25]}
                displayCoordinates={[1.357, 1.357, 1.357]}
            />,
        );
        const values = inputValues(container);
        expect(values).toContain("1.357");
        expect(values).not.toContain("0.250");
        const note = container.querySelector('[data-name="SelectionInspectorReadOnlyNote"]');
        expect(note).toBeInTheDocument();
        expect(note).toHaveTextContent("Switch to crystal to edit");
    });

    it("reports a units change", () => {
        const chosen = [];
        render(
            <SelectionInspector
                selectedAtomIndices={[0]}
                materialUnits="crystal"
                onDisplayUnitsChange={(units) => chosen.push(units)}
            />,
        );
        fireEvent.click(screen.getByRole("button", { name: "cartesian" }));
        expect(chosen).toEqual(["cartesian"]);
    });

    it("ignores a units change that would deselect both options", () => {
        const chosen = [];
        render(
            <SelectionInspector
                selectedAtomIndices={[0]}
                onDisplayUnitsChange={(units) => chosen.push(units)}
            />,
        );
        // ToggleButtonGroup reports null when the active button is clicked again.
        const activeButton = screen.getByRole("button", { name: "crystal" });
        expect(activeButton).toHaveAttribute("aria-pressed", "true");
        fireEvent.click(activeButton);
        expect(chosen).toEqual([]);
    });

    it("prefers a focused draft over the committed value", () => {
        const { container } = render(
            <SelectionInspector
                selectedAtomIndices={[0]}
                selectedCoordinates={[0.25, 0.25, 0.25]}
                coordinateDrafts={["-", null, null]}
                elementDraft="G"
            />,
        );
        const values = inputValues(container);
        expect(values).toContain("-");
        expect(values).toContain("G");
    });

    it("lays the three coordinates out as sharing columns, not fixed widths", () => {
        // Fixed-width fields pushed the third one past the card's right edge; equal columns that
        // are allowed to shrink is what keeps Z on screen.
        const { container } = render(
            <SelectionInspector selectedAtomIndices={[0]} selectedCoordinates={[0, 0, 0]} />,
        );
        const style = window.getComputedStyle(
            container.querySelector('[data-name="SelectionInspectorCoordinates"]'),
        );
        expect(style.display).toBe("grid");
        expect(style.gridTemplateColumns).toBe("repeat(3, minmax(0, 1fr))");
    });

    it("releases the InputBase min-width that would overflow the card", () => {
        // MUI's InputBase root sets min-width: 75px, wider than the column it sits in. Matched by
        // class substring because MuiClassNameSetup renames MUI classes to "wave-Mui*".
        render(<SelectionInspector selectedAtomIndices={[0]} selectedCoordinates={[0, 0, 0]} />);
        const inputBaseRoot = screen.getByLabelText("Z").closest('[class*="InputBase-root"]');
        expect(window.getComputedStyle(inputBaseRoot).minWidth).toMatch(/^0(px)?$/);
    });

    it("scrolls inside its own bounds rather than overflowing the canvas (F1)", () => {
        const { container } = render(<SelectionInspector selectedAtomIndices={[]} />);
        const style = window.getComputedStyle(
            container.querySelector('[data-name="SelectionInspector"]'),
        );
        expect(style.maxHeight).toBe("100%");
        expect(style.overflowY).toBe("auto");
    });
});
