import { fireEvent, render } from "@testing-library/react";
import React from "react";

import { INSPECTOR_WIDTH, PILL_COMPACT_WIDTH_PX } from "../../../src/components/chromeLayout";
import ModePill from "../../../src/components/ModePill";

/**
 * Degrading gracefully when the viewer is embedded.
 *
 * The viewer ships inside host applications, where its panel can be a few hundred pixels wide inside a
 * wide window. Measured at 520×900 the edit-mode pill was 520 px and overlapped the icon strip, the
 * selection inspector *and* the edit toolbar at once; at 700 and 900 it still overlapped the inspector.
 * Browser measurement is what found that and what proves it fixed - these tests pin the decisions
 * underneath, which jsdom can reach.
 */
describe("embedded layout", () => {
    /**
     * jsdom performs no layout, so ResizeObserver never fires and every rect is zero. The pill treats
     * an unmeasured container as "there is room", so this stubs the measurement to drive both sides.
     */
    const withObservedWidth = (width, renderElement) => {
        const originalRect = Element.prototype.getBoundingClientRect;
        Element.prototype.getBoundingClientRect = function getBoundingClientRect() {
            return { width, height: 34, top: 0, left: 0, right: width, bottom: 34, x: 0, y: 0 };
        };
        try {
            return renderElement();
        } finally {
            Element.prototype.getBoundingClientRect = originalRect;
        }
    };

    const findPillContainer = (container) =>
        container.querySelector('[data-name="ModePillContainer"]');
    const pillText = (container) =>
        container.querySelector('[data-name="ModePill-edit"]').textContent;
    const containerStyle = (container) => window.getComputedStyle(findPillContainer(container));

    it("keeps the bindings when the container has room", () => {
        const { container } = withObservedWidth(PILL_COMPACT_WIDTH_PX + 40, () =>
            render(<ModePill isEditModeActive />),
        );
        expect(pillText(container)).toContain("drag = move");
        expect(findPillContainer(container)).toHaveAttribute("data-compact", "false");
    });

    it("drops the bindings, not the mode or the exit, when the container is tight", () => {
        let exited = 0;
        const { container } = withObservedWidth(PILL_COMPACT_WIDTH_PX - 40, () =>
            render(
                <ModePill
                    isEditModeActive
                    onExitEditMode={() => {
                        exited += 1;
                    }}
                />,
            ),
        );
        // What survives is what a user cannot recover without: which mode they are in, and the way
        // out. The bindings are a reminder, and the shortcuts sheet still lists them.
        expect(pillText(container)).toContain("EDIT");
        expect(pillText(container)).not.toContain("drag = move");
        // Asserted by using it, not by finding it: the exit still has to work in the compact form.
        fireEvent.click(container.querySelector('[data-name="ModePill-edit"] button'));
        expect(exited).toBe(1);
    });

    it("treats an unmeasured container as roomy rather than as its narrowest form", () => {
        // Zero-everything rects are what a no-layout environment reports; degrading to the compact
        // pill there would make every other test assert the wrong rendering.
        const { container } = render(<ModePill isEditModeActive />);
        expect(findPillContainer(container)).toHaveAttribute("data-compact", "false");
        expect(pillText(container)).toContain("drag = move");
    });

    it("moves to the left edge when compact, leaving the top-right to the inspector", () => {
        const roomy = withObservedWidth(PILL_COMPACT_WIDTH_PX + 40, () =>
            render(<ModePill isEditModeActive />),
        );
        const tight = withObservedWidth(PILL_COMPACT_WIDTH_PX - 40, () =>
            render(<ModePill isEditModeActive />),
        );
        expect(containerStyle(roomy.container).alignItems).toBe("center");
        expect(containerStyle(tight.container).alignItems).toBe("flex-start");
    });

    it("reserves the inspector's width on the right only while editing", () => {
        // A measurement pill has the top-right corner to itself, so insetting for the inspector there
        // would shrink the space it is measuring for no reason.
        const editing = render(<ModePill isEditModeActive />);
        const measuring = render(
            <ModePill
                activeMeasurement={{ isActive: true, measurementType: "distance", values: [] }}
            />,
        );
        expect(containerStyle(editing.container).right).toContain(INSPECTOR_WIDTH);
        expect(containerStyle(measuring.container).right).not.toContain(INSPECTOR_WIDTH);
    });

    it("never spans the full width, so it cannot sit under the edge chrome", () => {
        const style = containerStyle(render(<ModePill isEditModeActive />).container);
        // left: 0 / right: 0 is what let the pill run under the icon strip and the edit toolbar.
        expect(style.left).not.toMatch(/^0(px)?$/);
        expect(style.right).not.toMatch(/^0(px)?$/);
        expect(style.left).not.toBe("");
        expect(style.right).not.toBe("");
    });
});
