import { ApiError } from "../api/httpClient";

export type FieldErrorMap = Record<string, string>;

function normalizeFieldName(fieldName: string): string {
  return fieldName.replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
}

export function mapApiValidationErrors(
  error: unknown,
  supportedFields: readonly string[],
  fieldAliases: Record<string, string> = {}
): FieldErrorMap {
  if (!(error instanceof ApiError) || ![400, 422].includes(error.status)) {
    return {};
  }

  const supportedFieldNames = new Map(
    supportedFields.map((fieldName) => [normalizeFieldName(fieldName), fieldName])
  );
  const mappedErrors: FieldErrorMap = {};

  for (const serverFieldName of Object.keys(error.validationErrors)) {
    const fieldPath = serverFieldName.split(".").pop() ?? serverFieldName;
    const aliasedFieldName = fieldAliases[fieldPath] ?? fieldPath;
    const supportedFieldName = supportedFieldNames.get(
      normalizeFieldName(aliasedFieldName)
    );
    if (supportedFieldName) {
      mappedErrors[supportedFieldName] = "validation:serverField";
    }
  }

  return mappedErrors;
}

export function focusFirstInvalidField(container?: ParentNode | null): void {
  const root = container ?? document;
  const firstInvalidField = root.querySelector<HTMLElement>(
    '[aria-invalid="true"]'
  );
  if (!firstInvalidField) return;
  firstInvalidField.scrollIntoView?.({ behavior: "smooth", block: "center" });
  firstInvalidField.focus({ preventScroll: true });
}
