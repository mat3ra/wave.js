import { fireEvent, render } from "@testing-library/react";
import PropTypes from "prop-types";
import React from "react";

import { ViewerErrorBoundary } from "../../../src/components/ViewerErrorBoundary";
import ViewerStatus from "../../../src/components/ViewerStatus";

const findRetryButton = (container) =>
    container.querySelector('button[data-name="ViewerStatusRetry"]');

describe("ViewerStatus", () => {
    it("renders nothing while a structure is showing", () => {
        expect(render(<ViewerStatus />).container).toBeEmptyDOMElement();
        expect(render(<ViewerStatus kind={null} />).container).toBeEmptyDOMElement();
    });

    it("shows a spinner while building", () => {
        const { container } = render(<ViewerStatus kind="loading" />);
        expect(container.querySelector('[data-name="ViewerStatus-loading"]')).toBeInTheDocument();
        expect(container).toHaveTextContent("Building the structure");
    });

    it("explains an empty structure and points at the way out", () => {
        const { container } = render(<ViewerStatus kind="empty" />);
        expect(container).toHaveTextContent("no atoms");
        expect(container).toHaveTextContent("undo");
    });

    it("shows the failure reason verbatim, not just that it failed", () => {
        const { container } = render(
            <ViewerStatus kind="error" message="vertices[17] is undefined" />,
        );
        expect(container.querySelector('[data-name="ViewerStatusMessage"]').textContent).toBe(
            "vertices[17] is undefined",
        );
    });

    it("reassures that the structure survived the render failure", () => {
        expect(render(<ViewerStatus kind="error" message="x" />).container).toHaveTextContent(
            "structure itself is unchanged",
        );
    });

    it("offers a retry only for an error, and only when one is wired", () => {
        let retried = 0;
        const { container } = render(
            <ViewerStatus
                kind="error"
                message="x"
                onRetry={() => {
                    retried += 1;
                }}
            />,
        );
        fireEvent.click(findRetryButton(container));
        expect(retried).toBe(1);

        expect(findRetryButton(render(<ViewerStatus kind="error" message="x" />).container)).toBe(
            null,
        );
        expect(
            findRetryButton(render(<ViewerStatus kind="empty" onRetry={() => {}} />).container),
        ).toBe(null);
    });

    it("leaves the toolbars reachable for empty and error, and covers the canvas while loading", () => {
        const backgroundOf = (kind) => {
            const { container } = render(<ViewerStatus kind={kind} message="x" />);
            return window.getComputedStyle(
                container.querySelector(`[data-name="ViewerStatus-${kind}"]`),
            ).backgroundColor;
        };
        // jsdom reports `transparent` as its computed value.
        const TRANSPARENT = "rgba(0, 0, 0, 0)";
        expect(backgroundOf("loading")).not.toBe(TRANSPARENT);
        expect(backgroundOf("error")).toBe(TRANSPARENT);
        expect(backgroundOf("empty")).toBe(TRANSPARENT);
    });
});

/** A child that throws on demand, standing in for a scene build that fails. */
function Exploder({ shouldThrow }) {
    if (shouldThrow) throw new Error("vertices[17] is undefined");
    return <div className="ok">rendered</div>;
}
Exploder.propTypes = { shouldThrow: PropTypes.bool.isRequired };

describe("ViewerErrorBoundary", () => {
    // React logs caught errors through console.error; silence it so a passing run stays readable.
    let consoleError;
    beforeEach(() => {
        consoleError = console.error;
        console.error = () => {};
    });
    afterEach(() => {
        console.error = consoleError;
    });

    it("passes children through when nothing throws", () => {
        const { container } = render(
            <ViewerErrorBoundary>
                <Exploder shouldThrow={false} />
            </ViewerErrorBoundary>,
        );
        expect(container.querySelector(".ok")).toBeInTheDocument();
    });

    it("catches a throw, reports the error, and stops rendering the broken subtree", () => {
        const caught = [];
        const { container } = render(
            <ViewerErrorBoundary onError={(error) => caught.push(error.message)}>
                <Exploder shouldThrow />
            </ViewerErrorBoundary>,
        );
        expect(caught).toEqual(["vertices[17] is undefined"]);
        // Rendering it again would throw again, so the boundary renders nothing and the parent
        // owns the message.
        expect(container.querySelector(".ok")).not.toBeInTheDocument();
    });

    it("remounts children when the parent bumps resetKey", () => {
        const { container, rerender } = render(
            <ViewerErrorBoundary resetKey={0}>
                <Exploder shouldThrow />
            </ViewerErrorBoundary>,
        );
        expect(container.querySelector(".ok")).not.toBeInTheDocument();

        // The retry: the failure is cleared and a working child is mounted again.
        rerender(
            <ViewerErrorBoundary resetKey={1}>
                <Exploder shouldThrow={false} />
            </ViewerErrorBoundary>,
        );
        expect(container.querySelector(".ok")).toBeInTheDocument();
    });

    it("stays failed across an unrelated re-render, so a retry has to be deliberate", () => {
        const { container, rerender } = render(
            <ViewerErrorBoundary resetKey={7}>
                <Exploder shouldThrow />
            </ViewerErrorBoundary>,
        );
        rerender(
            <ViewerErrorBoundary resetKey={7}>
                <Exploder shouldThrow={false} />
            </ViewerErrorBoundary>,
        );
        expect(container.querySelector(".ok")).not.toBeInTheDocument();
    });
});
