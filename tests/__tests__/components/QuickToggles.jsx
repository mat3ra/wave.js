import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";

import QuickToggles from "../../../src/components/QuickToggles";

const item = (overrides = {}) => ({
    id: "bonds",
    title: "Bonds",
    hotKey: "b",
    isActive: false,
    icon: <span className="icon" />,
    onToggle: () => {},
    ...overrides,
});

const findToggleButton = (container, id = "bonds") =>
    container.querySelector(`button[data-name="QuickToggle-${id}"]`);

describe("QuickToggles", () => {
    it("renders nothing when given no items", () => {
        expect(render(<QuickToggles />).container).toBeEmptyDOMElement();
        expect(render(<QuickToggles items={[]} />).container).toBeEmptyDOMElement();
    });

    it("renders one control per item", () => {
        const { container } = render(
            <QuickToggles
                items={[item(), item({ id: "axes", title: "Axes", hotKey: undefined })]}
            />,
        );
        expect(container.querySelector('[data-name="QuickToggle-bonds"]')).toBeInTheDocument();
        expect(container.querySelector('[data-name="QuickToggle-axes"]')).toBeInTheDocument();
    });

    it("reports on/off state to assistive tech, not only in colour", () => {
        const on = render(<QuickToggles items={[item({ isActive: true })]} />);
        const off = render(<QuickToggles items={[item({ isActive: false })]} />);
        expect(findToggleButton(on.container)).toHaveAttribute("aria-pressed", "true");
        expect(findToggleButton(off.container)).toHaveAttribute("aria-pressed", "false");
    });

    it("marks the active state on the element, so it is assertable and inspectable", () => {
        const { container } = render(<QuickToggles items={[item({ isActive: true })]} />);
        expect(findToggleButton(container)).toHaveAttribute("data-active", "true");
    });

    it("calls back on click", () => {
        let toggled = 0;
        const { container } = render(
            <QuickToggles
                items={[
                    item({
                        onToggle: () => {
                            toggled += 1;
                        },
                    }),
                ]}
            />,
        );
        fireEvent.click(findToggleButton(container));
        expect(toggled).toBe(1);
    });

    it("appends the hotkey to the tooltip, and omits it when there is none", async () => {
        const { container } = render(
            <QuickToggles
                items={[item(), item({ id: "axes", title: "Axes", hotKey: undefined })]}
            />,
        );

        fireEvent.mouseOver(findToggleButton(container, "bonds"));
        expect(await screen.findByRole("tooltip")).toHaveTextContent("Bonds [B]");
        fireEvent.mouseLeave(findToggleButton(container, "bonds"));

        fireEvent.mouseOver(findToggleButton(container, "axes"));
        expect(await screen.findByRole("tooltip", { name: "Axes" })).toHaveTextContent(/^Axes$/);
    });

    it("labels each control, since the face of it is only an icon", () => {
        render(<QuickToggles items={[item()]} />);
        expect(screen.getByRole("button", { name: "Bonds" })).toHaveAttribute(
            "data-name",
            "QuickToggle-bonds",
        );
    });

    it("sits clear of the status bar", () => {
        const { container } = render(<QuickToggles items={[item()]} />);
        const style = window.getComputedStyle(
            container.querySelector('[data-name="QuickToggles"]'),
        );
        // The status bar is ~34px tall and pinned to bottom: 0.
        expect(style.bottom).toBe("3em");
        // The row itself must not swallow canvas clicks; only the buttons opt back in.
        expect(style.pointerEvents).toBe("none");
    });
});
