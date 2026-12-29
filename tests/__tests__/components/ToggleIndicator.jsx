import { Made } from "@mat3ra/made";
import { fireEvent, render } from "@testing-library/react";
import React from "react";

import { ThreeDEditor } from "../../../src/components/ThreeDEditor";
import ToggleIndicator from "../../../src/components/ToggleIndicator";
import settings from "../../../src/settings";
import { MATERIAL_CONFIG } from "../../enums";
import { renderInSizedContainer } from "../../helpers/render";
import { SELECTORS } from "../../selectors";

const findIndicator = (container) => container.querySelector('[data-name="ToggleIndicator"]');
const findKeycap = (container) => container.querySelector('kbd[data-name="ToggleIndicatorKey"]');

describe("ToggleIndicator", () => {
    it("distinguishes on from off by state, not only by colour", () => {
        // The defect this replaces used one shape - a checkmark - for both answers, separated
        // only by how grey it was.
        const on = render(<ToggleIndicator isActive />);
        const off = render(<ToggleIndicator isActive={false} />);
        expect(findIndicator(on.container)).toHaveAttribute("data-active", "true");
        expect(findIndicator(off.container)).toHaveAttribute("data-active", "false");
    });

    it("states on/off in text, so the state is not carried by pixels alone", () => {
        expect(render(<ToggleIndicator isActive />).container).toHaveTextContent("on");
        expect(render(<ToggleIndicator isActive={false} />).container).toHaveTextContent("off");
    });

    it("defaults to off", () => {
        expect(findIndicator(render(<ToggleIndicator />).container)).toHaveAttribute(
            "data-active",
            "false",
        );
    });

    it("renders a keycap for the hotkey, upper-cased", () => {
        const keycap = findKeycap(render(<ToggleIndicator hotKey="b" />).container);
        expect(keycap).toBeInTheDocument();
        expect(keycap.textContent).toBe("B");
    });

    it("reserves the keycap slot for an item with no hotkey, rather than collapsing it", () => {
        // Omitting it let each row size itself, so the switches landed at different offsets down the
        // View menu - a column of toggles that does not line up reads as a rendering fault. The slot
        // stays, empty and hidden, so every switch is the same distance from the right edge.
        const slot = findKeycap(render(<ToggleIndicator />).container);
        expect(slot).toBeInTheDocument();
        expect(slot.textContent).toBe("");
        expect(slot).toHaveAttribute("aria-hidden", "true");
    });

    it("gives the keycap slot the same width with and without a hotkey", () => {
        const withKey = findKeycap(render(<ToggleIndicator hotKey="b" />).container);
        const withoutKey = findKeycap(render(<ToggleIndicator />).container);
        // Same declared width is what keeps the switch column aligned; jsdom does no layout, so the
        // style is the assertable form of it.
        expect(window.getComputedStyle(withoutKey).width).toBe(
            window.getComputedStyle(withKey).width,
        );
        expect(window.getComputedStyle(withoutKey).visibility).toBe("hidden");
        expect(window.getComputedStyle(withKey).visibility).toBe("visible");
    });

    it("keeps the switch out of the accessibility tree - the menu row is the control", () => {
        const { container } = render(<ToggleIndicator isActive />);
        expect(container.querySelector('[aria-hidden="true"]')).toBeInTheDocument();
    });
});

describe("View menu toggles", () => {
    const openViewMenu = () => {
        renderInSizedContainer(<ThreeDEditor material={new Made.Material(MATERIAL_CONFIG)} />);
        fireEvent.click(document.querySelector(`button${SELECTORS.interactiveIconToolbar}`));
        fireEvent.click(document.querySelector(`button${SELECTORS.viewIconToolbar}`));
    };

    it("renders a toggle indicator per view toggle rather than a checkmark", () => {
        openViewMenu();
        expect(document.querySelectorAll('[data-name="ToggleIndicator"]').length).toBeGreaterThan(
            0,
        );
    });

    it("advertises the bonds hotkey in the indicator slot, not inside the label", () => {
        openViewMenu();
        const bondsKey = settings.hotKeysConfig.toggleBonds.toUpperCase();
        const keycaps = Array.from(
            document.querySelectorAll('[data-name="ToggleIndicatorKey"]'),
            (keycap) => keycap.textContent,
        );
        expect(keycaps).toContain(bondsKey);
        // The label itself no longer carries a bracketed key.
        expect(document.body).not.toHaveTextContent(`[${bondsKey}]`);
    });
});
