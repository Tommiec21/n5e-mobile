/**
 * The small part of Foundry's data layer that the System's data models use, so they run on a phone.
 * Import this before anything in src/system/data (engine/index.js does). If a System update starts
 * using a field type that isn't here, tests/engine.test.mjs fails; add it below.
 */
import N5E from "../system/config/index.mjs";

const copy = v => (v && typeof v === "object" ? structuredClone(v) : v);

class DataField {
  constructor(options = {}) { this.options = options ?? {}; this.initial = this.options.initial; }
  getInitial() { return typeof this.initial === "function" ? this.initial() : copy(this.initial); }
  initialize(value) { return value; }
}
class StringField extends DataField { getInitial() { return super.getInitial() ?? ""; } }
class HTMLField extends StringField {}
class ColorField extends StringField {}
class NumberField extends DataField { getInitial() { return super.getInitial() ?? null; } }
class BooleanField extends DataField { getInitial() { return super.getInitial() ?? false; } }
class ObjectField extends DataField {
  getInitial() { return super.getInitial() ?? {}; }
  initialize(value) { return structuredClone(value ?? {}); }
}
class SchemaField extends DataField {
  constructor(fields, options) { super(options); this.fields = fields; }
  getInitial() { return Object.fromEntries(Object.entries(this.fields).map(([k, f]) => [k, f.getInitial()])); }
  initialize(value) {
    return Object.fromEntries(Object.entries(this.fields).map(([k, f]) => [k, f.initialize(value?.[k] ?? f.getInitial())]));
  }
}
class ArrayField extends DataField {
  constructor(element, options) { super(options); this.element = element; }
  getInitial() { return super.getInitial() ?? []; }
  initialize(value) { return [...(value ?? [])].map(v => this.element.initialize(v)); }
}
class SetField extends ArrayField { initialize(value) { return new Set(super.initialize(value)); } }
class TypedObjectField extends DataField {
  constructor(element, options) { super(options); this.element = element; }
  getInitial() { return {}; }
  initialize(value) { return Object.fromEntries(Object.entries(value ?? {}).map(([k, v]) => [k, this.element.initialize(v)])); }
}
class TypeDataModel {
  constructor(source = {}, { parent = null } = {}) {
    this.parent = parent;
    Object.assign(this, this.constructor.schema.initialize(this.constructor.migrateData(structuredClone(source ?? {}))));
  }
  static get schema() {
    if ( !Object.hasOwn(this, "_schema") ) this._schema = new SchemaField(this.defineSchema());
    return this._schema;
  }
  static migrateData(source) { return source; }
}

globalThis.foundry ??= {
  abstract: { TypeDataModel },
  data: { fields: { DataField, StringField, HTMLField, ColorField, NumberField, BooleanField, ObjectField, SchemaField, ArrayField, SetField, TypedObjectField } }
};
globalThis.CONFIG ??= { N5E };
