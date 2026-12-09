import { Plus, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Modal } from "../../../components/ui/Modal";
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
  /** Returns true when the save was accepted (the dialog then closes). */
  onSave: (entry: VaultEntry) => boolean;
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

  const [touched, setTouched] = useState(false);

  function handleSubmit(close: () => void) {
    setTouched(true);
    if (!label.trim()) return;

    const accepted = onSave({
      id: initialEntry?.id ?? "",
      categoryId,
      label: label.trim(),
      notes: notes.trim(),
      fields: fields.filter((field) => field.key.trim() || field.value.trim()),
      plateNumber: effectiveShowPlate ? sanitizePlate(plateNumber) : "",
      plateImage,
      showPlate: effectiveShowPlate,
      createdAt: initialEntry?.createdAt ?? 0, // set on save
    });
    if (accepted) close();
  }

  return (
    <Modal onClose={onClose} title={initialEntry ? "Edit entry" : "New entry"}>
      {(close) => (
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault();
            handleSubmit(close);
          }}
        >
          <div className="form-scroll">
            <label className="field">
              <span className="field-label">Category</span>
              <select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
                {categories.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span className="field-label">Label</span>
              <input
                aria-invalid={touched && !label.trim()}
                autoComplete="off"
                placeholder="e.g. Car registration"
                value={label}
                onChange={(event) => setLabel(event.target.value)}
              />
              {touched && !label.trim() ? <span className="field-error">Give this entry a label.</span> : null}
            </label>

            {plateEnabled ? (
              <label className="switch-row">
                <span>Show license plate</span>
                <span className="switch">
                  <input checked={showPlate} onChange={(event) => setShowPlate(event.target.checked)} type="checkbox" />
                  <span aria-hidden />
                </span>
              </label>
            ) : null}

            {effectiveShowPlate ? (
              <div className="plate-editor">
                <label className="field">
                  <span className="field-label">Plate number</span>
                  <input
                    autoCapitalize="characters"
                    maxLength={7}
                    value={plateNumber}
                    onChange={(event) => setPlateNumber(sanitizePlate(event.target.value))}
                  />
                </label>
                <div className="segmented" role="radiogroup" aria-label="Plate style">
                  {(["plate0.png", "plate1.png"] as const).map((image, index) => (
                    <label className={`segment${plateImage === image ? " active" : ""}`} key={image}>
                      <input checked={plateImage === image} onChange={() => setPlateImage(image)} type="radio" />
                      Style {index + 1}
                    </label>
                  ))}
                </div>
                <PlatePreview plateImage={plateImage} plateNumber={plateNumber} />
              </div>
            ) : null}

            <div className="field">
              <span className="field-label">Fields</span>
              <div className="kv-list">
                {fields.map((field, index) => (
                  <div className="kv-row" key={index}>
                    <input
                      aria-label="Field name"
                      placeholder="Name"
                      value={field.key}
                      onChange={(event) => updateField(index, { key: event.target.value })}
                    />
                    <input
                      aria-label="Field value"
                      autoComplete="off"
                      placeholder="Value"
                      value={field.value}
                      onChange={(event) => updateField(index, { value: event.target.value })}
                    />
                    <button aria-label="Remove field" className="icon-btn icon-btn-sm" onClick={() => removeField(index)} type="button">
                      <X size={16} strokeWidth={1.75} />
                    </button>
                  </div>
                ))}
              </div>
              <button className="btn btn-ghost btn-sm add-field" onClick={addField} type="button">
                <Plus aria-hidden size={16} strokeWidth={1.75} /> Add field
              </button>
            </div>

            <label className="field">
              <span className="field-label">Notes</span>
              <textarea rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} />
            </label>
          </div>

          <div className="dialog-actions">
            <button className="btn btn-secondary" onClick={close} type="button">
              Cancel
            </button>
            <button className="btn btn-primary" type="submit">
              {initialEntry ? "Save entry" : "Create entry"}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
