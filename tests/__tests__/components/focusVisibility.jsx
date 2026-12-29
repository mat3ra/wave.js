import { render, screen } from "@testing-library/react";
import React from "react";

import ModePill from "../../../src/components/ModePill";
import SquareIconButton from "../../../src/components/SquareIconButton";

/**
 * Focus visibility (U-11, finding F9). `disableFocusRipple` removed MUI's only focus affordance and
 * nothing replaced it, so on the running app a keyboard-focused toolbar button measured
 * `outline: none`, `box-shadow: none` and a transparent background - focus was invisible.
 *
 * jsdom matches no `:focus-visible` state, so these assert the rule is *declared* in the stylesheet
 * emotion injects for the button. The visual result was measured in a real browser instead: outline
 * goes from `none`/0px to `solid`/2px in the theme's primary colour.
 */

/** The CSS rules whose selector targets one of the element's classes. */
const cssRulesOf = (element) => {
    const classSelectors = Array.from(element.classList, (className) => `.${className}`);
    return Array.from(document.styleSheets)
        .flatMap((sheet) => Array.from(sheet.cssRules))
        .filter(
            (rule) =>
                rule.selectorText &&
                classSelectors.some((classSelector) => rule.selectorText.includes(classSelector)),
        );
};

/** The rule that carries the focus ring. */
const focusRuleOf = (element) =>
    cssRulesOf(element).find((rule) => rule.selectorText.endsWith(":focus-visible"));

const renderSquareIconButton = (props = {}) =>
    render(
        // eslint-disable-next-line react/jsx-props-no-spreading
        <SquareIconButton title="Bonds" onClick={() => {}} {...props}>
            <span />
        </SquareIconButton>,
    ).container.querySelector("button");

describe("SquareIconButton focus ring", () => {
    it("declares a focus-visible outline", () => {
        const rule = focusRuleOf(renderSquareIconButton());
        expect(rule).toBeDefined();
        expect(rule.style.outline).not.toBe("");
    });

    it("uses focus-visible, not focus, so a mouse click leaves no ring behind", () => {
        const selectors = cssRulesOf(renderSquareIconButton()).map((rule) => rule.selectorText);
        expect(selectors.some((selector) => /:focus(?!-visible)/.test(selector))).toBe(false);
    });

    it("merges a caller's sx on top instead of being replaced by it", () => {
        // The spread used to come after sx, so passing sx silently dropped borderRadius - and now
        // would drop the focus ring with it.
        const button = renderSquareIconButton({ sx: { opacity: 0.5 } });
        const style = window.getComputedStyle(button);
        expect(focusRuleOf(button)).toBeDefined();
        expect(style.borderRadius).toBe("0");
        expect(style.opacity).toBe("0.5");
    });

    it("keeps the square corners it always had", () => {
        expect(window.getComputedStyle(renderSquareIconButton()).borderRadius).toBe("0");
    });
});

describe("ModePill exit button focus ring", () => {
    it("declares its own ring, being a bare IconButton rather than a SquareIconButton", () => {
        render(<ModePill isEditModeActive onExitEditMode={() => {}} />);
        const rule = focusRuleOf(screen.getByRole("button", { name: "Exit edit mode" }));
        expect(rule).toBeDefined();
        expect(rule.style.outline).not.toBe("");
    });

    it("labels the exit control for screen readers", () => {
        render(<ModePill isEditModeActive onExitEditMode={() => {}} />);
        expect(screen.getByRole("button", { name: "Exit edit mode" })).toBeInTheDocument();
    });
});
