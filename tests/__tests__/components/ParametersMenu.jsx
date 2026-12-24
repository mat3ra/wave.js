import { createTheme } from "@mui/material/styles";
import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";

import ParametersMenu, {
    clampParameterSettings,
    getDrawnAtomCount,
    getParameterDefaults,
    PARAMETER_RANGES,
} from "../../../src/components/ParametersMenu";
import settings from "../../../src/settings";

const viewerSettings = (overrides = {}) => ({
    isViewAdjustable: true,
    atomRadiiScale: 0.2,
    repetitionsAlongLatticeVectorA: 1,
    repetitionsAlongLatticeVectorB: 1,
    repetitionsAlongLatticeVectorC: 1,
    chemicalConnectivityFactor: 1.05,
    ...overrides,
});

/** Renders the menu and records every settings patch it emits. */
const renderMenu = (overrides = {}, extraProps = {}) => {
    const changes = [];
    const result = render(
        <ParametersMenu
            viewerSettings={viewerSettings(overrides)}
            onSettingChange={(patch) => changes.push(patch)}
            /* eslint-disable-next-line react/jsx-props-no-spreading */
            {...extraProps}
        />,
    );
    return { ...result, changes };
};

const typeInto = (input, value) => fireEvent.change(input, { target: { value } });

const findRepetitionCost = (container) => container.querySelector('[data-name="RepetitionCost"]');

describe("getParameterDefaults", () => {
    it("takes defaults from settings, so reset cannot drift from the viewer's own start state", () => {
        const defaults = getParameterDefaults();
        expect(defaults.atomRadiiScale).toBe(settings.atomRadiiScale);
        expect(defaults.chemicalConnectivityFactor).toBe(settings.chemicalConnectivityFactor);
        expect(defaults.repetitionsAlongLatticeVectorA).toBe(settings.repetitions);
    });
});

describe("getDrawnAtomCount", () => {
    it("multiplies the repetitions by the atoms in the cell", () => {
        expect(
            getDrawnAtomCount(
                {
                    repetitionsAlongLatticeVectorA: 4,
                    repetitionsAlongLatticeVectorB: 4,
                    repetitionsAlongLatticeVectorC: 4,
                },
                24,
            ),
        ).toBe(1536);
    });

    it("treats a missing repetition as one rather than collapsing the count to zero", () => {
        expect(getDrawnAtomCount({ repetitionsAlongLatticeVectorA: 2 }, 10)).toBe(20);
    });

    it("is zero when the cell's atom count is unknown", () => {
        expect(getDrawnAtomCount({ repetitionsAlongLatticeVectorA: 3 })).toBe(0);
    });
});

describe("ParametersMenu", () => {
    it("gives radius and bond cutoff a slider, with its range stated somewhere visible", () => {
        const { container } = renderMenu();
        const slider = container.querySelector(
            '[data-name="ParameterSlider-atomRadiiScale"] input[type="range"]',
        );
        expect(Number(slider.min)).toBe(PARAMETER_RANGES.atomRadiiScale.min);
        expect(Number(slider.max)).toBe(PARAMETER_RANGES.atomRadiiScale.max);
        // The range has to be visible somewhere, since the input's own attributes are invisible.
        // Read from the constant rather than spelled out, so changing the range cannot leave this
        // asserting a number the UI no longer shows.
        const { min, max } = PARAMETER_RANGES.atomRadiiScale;
        expect(container.querySelector('[data-name="Parameter-atomRadiiScale"]')).toHaveTextContent(
            `${min}–${max}`,
        );
        expect(
            container.querySelector('[data-name="ParameterSlider-chemicalConnectivityFactor"]'),
        ).toBeInTheDocument();
    });

    it("reports a slider move as a settings patch", () => {
        const { container, changes } = renderMenu();
        typeInto(
            container.querySelector(
                '[data-name="ParameterSlider-atomRadiiScale"] input[type="range"]',
            ),
            "0.6",
        );
        expect(changes).toEqual([{ atomRadiiScale: 0.6 }]);
    });

    it("clamps a typed value into range instead of accepting nonsense", () => {
        const { container, changes } = renderMenu();
        const field = container.querySelector("input#atomRadiiScale");
        typeInto(field, "999");
        typeInto(field, "-5");
        // A number input sanitizes "abc" to "", which parses as NaN all the same.
        typeInto(field, "abc");
        expect(changes).toEqual([
            { atomRadiiScale: PARAMETER_RANGES.atomRadiiScale.max },
            { atomRadiiScale: PARAMETER_RANGES.atomRadiiScale.min },
            { atomRadiiScale: PARAMETER_RANGES.atomRadiiScale.min },
        ]);
    });

    it("changes all three repetitions together while linked", () => {
        const { changes } = renderMenu();
        typeInto(screen.getByLabelText("Repetitions along A"), "3");
        expect(changes).toEqual([
            {
                repetitionsAlongLatticeVectorA: 3,
                repetitionsAlongLatticeVectorB: 3,
                repetitionsAlongLatticeVectorC: 3,
            },
        ]);
    });

    it("changes one repetition at a time once unlinked", () => {
        const { container, changes } = renderMenu();
        const linkButton = container.querySelector('button[data-name="RepetitionLink"]');
        fireEvent.click(linkButton);
        expect(linkButton).toHaveAttribute("data-active", "false");
        typeInto(screen.getByLabelText("Repetitions along B"), "2");
        expect(changes).toEqual([{ repetitionsAlongLatticeVectorB: 2 }]);
    });

    it("reports the link state to assistive tech", () => {
        const { container } = renderMenu();
        expect(container.querySelector('button[data-name="RepetitionLink"]')).toHaveAttribute(
            "aria-pressed",
            "true",
        );
    });

    it("says what a repetition will cost, given the cell's atom count", () => {
        const { container } = renderMenu(
            {
                repetitionsAlongLatticeVectorA: 2,
                repetitionsAlongLatticeVectorB: 2,
                repetitionsAlongLatticeVectorC: 2,
            },
            { atomCountInCell: 24 },
        );
        const cost = findRepetitionCost(container);
        expect(cost).toBeInTheDocument();
        // "2 × 2 × 2 → 192 atoms": the product and the resulting count, which is the whole point of
        // the line. It used to also restate the per-cell count the status bar already shows.
        expect(cost).toHaveTextContent("2 × 2 × 2");
        expect(cost).toHaveTextContent("192 atoms");
        // 192 is 8 × the cell's 24, so the per-cell count is still doing its work here - it is just
        // no longer restated in the line, where the status bar already carries it.
        expect(cost).not.toHaveTextContent("in the cell");
    });

    it("warns rather than merely informs once the count gets large", () => {
        const { palette } = createTheme();
        const big = renderMenu(
            {
                repetitionsAlongLatticeVectorA: 10,
                repetitionsAlongLatticeVectorB: 10,
                repetitionsAlongLatticeVectorC: 10,
            },
            { atomCountInCell: 24 },
        );
        expect(findRepetitionCost(big.container)).toHaveStyle({ color: palette.warning.main });
        const small = renderMenu({}, { atomCountInCell: 24 });
        expect(findRepetitionCost(small.container)).toHaveStyle({ color: palette.text.secondary });
    });

    it("says nothing about cost when the atom count is unknown, rather than claiming zero", () => {
        const { container } = renderMenu();
        expect(findRepetitionCost(container)).not.toBeInTheDocument();
    });

    it("resets one parameter without touching the others", () => {
        const { changes } = renderMenu({ atomRadiiScale: 5 });
        fireEvent.click(screen.getByRole("button", { name: "Reset atomic radius" }));
        expect(changes).toEqual([{ atomRadiiScale: settings.atomRadiiScale }]);
    });

    it("resets everything from one control", () => {
        const { container, changes } = renderMenu({
            atomRadiiScale: 5,
            chemicalConnectivityFactor: 2,
        });
        fireEvent.click(container.querySelector('button[data-name="ResetAllParameters"]'));
        expect(changes).toEqual([getParameterDefaults()]);
    });
});

describe("clampParameterSettings", () => {
    it("clamps a value that arrived from outside the menu", () => {
        // A saved URL or a host's initialViewSettings can carry anything; before this, an
        // out-of-range radius rendered at its own value while the slider pinned at the maximum, then
        // snapped there on first touch.
        expect(clampParameterSettings({ atomRadiiScale: 3 }).atomRadiiScale).toBe(
            PARAMETER_RANGES.atomRadiiScale.max,
        );
        expect(clampParameterSettings({ atomRadiiScale: 0 }).atomRadiiScale).toBe(
            PARAMETER_RANGES.atomRadiiScale.min,
        );
    });

    it("clamps every setting it owns, repetitions included", () => {
        const clamped = clampParameterSettings({
            chemicalConnectivityFactor: 99,
            repetitionsAlongLatticeVectorA: 0,
            repetitionsAlongLatticeVectorB: 500,
        });
        expect(clamped.chemicalConnectivityFactor).toBe(
            PARAMETER_RANGES.chemicalConnectivityFactor.max,
        );
        expect(clamped.repetitionsAlongLatticeVectorA).toBe(PARAMETER_RANGES.repetitions.min);
        expect(clamped.repetitionsAlongLatticeVectorB).toBe(PARAMETER_RANGES.repetitions.max);
    });

    it("leaves keys it does not own, and absent keys, alone", () => {
        // isViewAdjustable is a boolean that travels in the same object; clamping must not touch it,
        // and a partial patch must not gain keys it did not carry.
        const clamped = clampParameterSettings({ isViewAdjustable: false, atomRadiiScale: 0.2 });
        expect(clamped.isViewAdjustable).toBe(false);
        expect(clamped.atomRadiiScale).toBe(0.2);
        expect(Object.keys(clampParameterSettings({}))).toEqual([]);
    });
});
