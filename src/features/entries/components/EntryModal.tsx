import { useMemo, useState } from "react";
import type { VaultCategory, VaultEntry, VaultField } from "../../vault/types";
import {
  DEFAULT_PLATE_IMAGE,
  isPlateCategory,
  sanitizePlate,
} from "../../vault/utils";
import { PlatePreview } from "../../vault/components/PlatePreview";

interface EntryModalProps {
  categories: VaultCategory[];
  initialEntry?: VaultEntry | null;
  defaultCategoryId?: string;
  onClose: () => void;
  onSave: (entry: VaultEntry) => void;
}

export function EntryModal({
  categories,
  initialEntry,
  defaultCategoryId,
  onClose,
  onSave,
}: EntryModalProps) {
  const initialCategoryId =
    initialEntry?.categoryId ?? defaultCategoryId ?? categories[0]?.id ?? "";
  const [categoryId, setCategoryId] = useState(initialCategoryId);
  const [label, setLabel] = useState(initialEntry?.label ?? "");
  const [notes, setNotes] = useState(initialEntry?.notes ?? "");
  const [plateNumber, setPlateNumber] = useState(
    initialEntry?.plateNumber ?? "",
  );
  const [showPlate, setShowPlate] = useState(initialEntry?.showPlate ?? true);
  const [plateImage, setPlateImage] = useState<"plate0.png" | "plate1.png">(
    initialEntry?.plateImage ?? DEFAULT_PLATE_IMAGE,
  );
  const [fields, setFields] = useState<VaultField[]>(
    initialEntry?.fields.length
      ? initialEntry.fields
      : [{ key: "", value: "" }],
  );

  const category = useMemo(
    () => categories.find((item) => item.id === categoryId),
    [categories, categoryId],
  );
  const plateEnabled = isPlateCategory(category);
  const effectiveShowPlate = plateEnabled && showPlate;

  function updateField(index: number, patch: Partial<VaultField>) {
    setFields((current) =>
      current.map((field, fieldIndex) =>
        fieldIndex === index ? { ...field, ...patch } : field,
      ),
    );
  }

  function addField() {
    setFields((current) => [...current, { key: "", value: "" }]);
  }

  function removeField(index: number) {
    setFields((current) =>
      current.filter((_, fieldIndex) => fieldIndex !== index),
    );
  }

  function handleSubmit() {
    if (!label.trim()) return;

    onSave({
      id: initialEntry?.id ?? "",
      categoryId,
      label: label.trim(),
      notes: notes.trim(),
      fields: fields.filter((field) => field.key.trim() || field.value.trim()),
      plateNumber: effectiveShowPlate ? sanitizePlate(plateNumber) : "",
      plateImage,
      showPlate: effectiveShowPlate,
      createdAt: initialEntry?.createdAt ?? Date.now(),
    });
  }

  return (
    <div
      className="overlay"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div className="modal">
        <div className="modal-title-row">
          <h3>{initialEntry ? "Edit Entry" : "Add Entry"}</h3>
          <button className="icon-button" onClick={onClose} type="button">
            ✕
          </button>
        </div>

        <label className="field-label">
          Category
          <select
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
          >
            {categories.map((item) => (
              <option key={item.id} value={item.id}>
                {item.visual.type === "icon" ? `${item.visual.value} ` : ""}
                {item.name}
              </option>
            ))}
          </select>
        </label>

        {plateEnabled && (
          <div className="toggle-row">
            <span>Show License Plate Graphic</span>
            <label className="switch">
              <input
                checked={showPlate}
                onChange={(event) => setShowPlate(event.target.checked)}
                type="checkbox"
              />
              <span />
            </label>
          </div>
        )}

        <label className="field-label">
          Label / Name
          <input
            value={label}
            onChange={(event) => setLabel(event.target.value)}
          />
        </label>

        {effectiveShowPlate && (
          <div className="stack gap-md">
            <label className="field-label">
              Plate Number
              <input
                maxLength={7}
                value={plateNumber}
                onChange={(event) =>
                  setPlateNumber(sanitizePlate(event.target.value))
                }
              />
            </label>

            <div className="choice-row">
              <label className="choice-card">
                <input
                  checked={plateImage === "plate0.png"}
                  onChange={() => setPlateImage("plate0.png")}
                  type="radio"
                />
                <span>Plate Style 1</span>
              </label>
              <label className="choice-card">
                <input
                  checked={plateImage === "plate1.png"}
                  onChange={() => setPlateImage("plate1.png")}
                  type="radio"
                />
                <span>Plate Style 2</span>
              </label>
            </div>

            <PlatePreview plateImage={plateImage} plateNumber={plateNumber} />
          </div>
        )}

        <div className="stack gap-sm">
          <div className="section-heading">Additional Fields</div>
          {fields.map((field, index) => (
            <div className="dynamic-row" key={index}>
              <input
                placeholder="Field name"
                value={field.key}
                onChange={(event) =>
                  updateField(index, { key: event.target.value })
                }
              />
              <input
                placeholder="Value"
                value={field.value}
                onChange={(event) =>
                  updateField(index, { value: event.target.value })
                }
              />
              <button
                className="rm-field"
                onClick={() => removeField(index)}
                type="button"
              >
                ✕
              </button>
            </div>
          ))}
          <button className="ghost-button" onClick={addField} type="button">
            Add field
          </button>
        </div>

        <label className="field-label">
          Notes
          <input
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </label>

        <div className="modal-actions">
          <button className="btn-ghost" onClick={onClose} type="button">
            Cancel
          </button>
          <button
            className="primary-button"
            onClick={handleSubmit}
            type="button"
          >
            {initialEntry ? "Save Entry" : "Create Entry"}
          </button>
        </div>
      </div>
    </div>
  );
}
