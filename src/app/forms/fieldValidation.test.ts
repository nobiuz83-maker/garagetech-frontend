// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/httpClient";
import { focusFirstInvalidField, mapApiValidationErrors } from "./fieldValidation";

describe("form field validation helpers", () => {
  it("maps supported Laravel 400 and 422 fields to translated field errors", () => {
    const apiError = new ApiError(422, "api:validation", {
      start_time: ["The start time is invalid."],
      "vehicles.0.vin": ["The VIN is invalid."],
      unknown_field: ["Invalid."],
    });

    expect(mapApiValidationErrors(apiError, ["startTime", "vehicleVin"], {
      vin: "vehicleVin",
    })).toEqual({ startTime: "validation:serverField", vehicleVin: "validation:serverField" });
  });

  it("leaves non-validation failures as general errors", () => {
    expect(mapApiValidationErrors(new ApiError(403, "api:forbidden", { name: ["Denied"] }), ["name"])).toEqual({});
    expect(mapApiValidationErrors(new Error("offline"), ["name"])).toEqual({});
  });

  it("focuses the first invalid field and scrolls its form into view", () => {
    const invalidField = document.createElement("input");
    invalidField.setAttribute("aria-invalid", "true");
    invalidField.scrollIntoView = vi.fn();
    const focus = vi.spyOn(invalidField, "focus");
    const form = document.createElement("form");
    form.append(invalidField);

    focusFirstInvalidField(form);

    expect(invalidField.scrollIntoView).toHaveBeenCalledOnce();
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });
});
