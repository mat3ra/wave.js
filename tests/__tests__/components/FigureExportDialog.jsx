import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";

import FigureExportDialog from "../../../src/components/FigureExportDialog";

/**
 * Figure export dialog (U-12). The assertions worth having are about what the dialog *promises*: the
 * numbers it reports are the numbers it exports, the caveats appear when they apply, and nothing is
 * committed until Export is pressed.
 *
 * The dialog portals into document.body, so everything is queried from the document.
 */
describe("FigureExportDialog", () => {
    const renderDialog = (props = {}) =>
        render(
            <FigureExportDialog
                isOpen
                viewportWidth={800}
                viewportHeight={600}
                // eslint-disable-next-line react/jsx-props-no-spreading
                {...props}
            />,
        );

    const find = (selector) => document.querySelector(selector);

    const summaryText = () => find('[data-name="FigureResolutionSummary"]').textContent;

    const click = (selector) => fireEvent.click(find(selector));

    it("renders nothing until opened", () => {
        render(<FigureExportDialog isOpen={false} />);
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        expect(find('button[data-name="FigureSize-custom"]')).not.toBeInTheDocument();
    });

    it("offers every size preset and background", () => {
        renderDialog();
        ["viewport", "single-column", "double-column", "slide", "custom"].forEach((id) => {
            expect(find(`button[data-name="FigureSize-${id}"]`)).toBeInTheDocument();
        });
        ["viewer", "white", "transparent"].forEach((id) => {
            expect(find(`input[data-name="FigureBackground-${id}"]`)).toBeInTheDocument();
        });
    });

    it("defaults to a publication-ready choice rather than the current canvas", () => {
        // The dialog exists for the case a canvas screenshot cannot serve, so its defaults are that
        // case: a column width, a white page, a scale bar.
        renderDialog();
        expect(summaryText()).toContain("180 × 135 mm");
        expect(find('input[data-name="FigureBackground-white"]')).toBeChecked();
        expect(find('input[data-name="FigureScaleBarToggle"]')).toBeChecked();
    });

    it("states the size in pixels and millimetres, and updates when the preset changes", () => {
        renderDialog();
        click('button[data-name="FigureSize-viewport"]');
        expect(summaryText()).toContain("800 × 600 px");
        click('button[data-name="FigureSize-single-column"]');
        expect(summaryText()).toContain("1004 ×");
        expect(summaryText()).toContain("85 × 64 mm at 300 dpi");
    });

    it("shows the pixel fields only for the custom preset", () => {
        renderDialog();
        expect(find('input[data-name="FigureCustomWidth"]')).not.toBeInTheDocument();
        click('button[data-name="FigureSize-custom"]');
        expect(find('input[data-name="FigureCustomWidth"]')).toBeInTheDocument();
        expect(find('input[data-name="FigureCustomHeight"]')).toBeInTheDocument();
    });

    it("follows the typed custom size", () => {
        renderDialog();
        click('button[data-name="FigureSize-custom"]');
        fireEvent.change(find('input[data-name="FigureCustomWidth"]'), {
            target: { value: "2400" },
        });
        expect(summaryText()).toContain("2400 ×");
    });

    it("exports exactly the numbers it displayed", () => {
        const onExport = jest.fn();
        renderDialog({ onExport });
        click('button[data-name="FigureSize-viewport"]');
        click('button[data-name="FigureExportConfirm"]');
        expect(onExport).toHaveBeenCalledWith({
            width: 800,
            height: 600,
            background: "white",
            includeScaleBar: true,
        });
    });

    it("passes the chosen background through", () => {
        const onExport = jest.fn();
        renderDialog({ onExport });
        click('input[data-name="FigureBackground-transparent"]');
        click('button[data-name="FigureExportConfirm"]');
        expect(onExport.mock.calls[0][0].background).toBe("transparent");
    });

    it("passes the scale bar choice through", () => {
        const onExport = jest.fn();
        renderDialog({ onExport });
        click('input[data-name="FigureScaleBarToggle"]');
        click('button[data-name="FigureExportConfirm"]');
        expect(onExport.mock.calls[0][0].includeScaleBar).toBe(false);
    });

    it("exports nothing on cancel", () => {
        const onExport = jest.fn();
        const onClose = jest.fn();
        renderDialog({ onExport, onClose });
        click('button[data-name="FigureExportCancel"]');
        expect(onExport).not.toHaveBeenCalled();
        expect(onClose).toHaveBeenCalled();
    });

    it("closes itself after exporting, so the figure is visible immediately", () => {
        const onClose = jest.fn();
        renderDialog({ onExport: () => {}, onClose });
        click('button[data-name="FigureExportConfirm"]');
        expect(onClose).toHaveBeenCalled();
    });

    it("warns that a perspective scale bar is not a single scale", () => {
        // The bar is exact only in the plane through the pivot, and a figure carrying a scale bar
        // that is quietly wrong elsewhere is worse than one with no bar at all.
        const perspective = renderDialog({ isCameraOrthographic: false });
        expect(find('[data-name="FigureScaleBarPerspectiveNotice"]')).toBeInTheDocument();
        perspective.unmount();

        renderDialog({ isCameraOrthographic: true });
        expect(find('[data-name="FigureScaleBarPerspectiveNotice"]')).not.toBeInTheDocument();
    });

    it("drops the perspective caveat when no bar is requested", () => {
        renderDialog({ isCameraOrthographic: false });
        click('input[data-name="FigureScaleBarToggle"]');
        expect(find('[data-name="FigureScaleBarPerspectiveNotice"]')).not.toBeInTheDocument();
    });

    it("says so when the request had to be scaled down to fit the GL limit", () => {
        renderDialog({ maxDimension: 1024 });
        expect(find('[data-name="FigureClampedNotice"]')).toBeInTheDocument();
        expect(summaryText()).toContain("1024 ×");
    });

    it("keeps a size selected when the active preset is clicked again", () => {
        // ToggleButtonGroup reports null in that case; a null would leave no size at all.
        renderDialog();
        click('button[data-name="FigureSize-double-column"]');
        click('button[data-name="FigureSize-double-column"]');
        expect(summaryText()).toContain("2126 ×");
    });

    it("survives an unmeasured canvas instead of reporting NaN", () => {
        renderDialog({ viewportWidth: 0, viewportHeight: 0 });
        expect(summaryText()).not.toContain("NaN");
    });
});
