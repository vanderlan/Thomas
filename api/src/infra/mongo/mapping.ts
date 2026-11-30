/**
 * Documents use PascalCase field names, `_id` as the public id and collections named after the
 * entity. Keeping this layout lets the API run on databases created by earlier versions.
 */
type Plain = Record<string, unknown>;

function isPlainObject(value: unknown): value is Plain {
  return (
    value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype
  );
}

export function fieldName(property: string): string {
  return property === 'publicId' ? '_id' : property.charAt(0).toUpperCase() + property.slice(1);
}

function propertyName(field: string): string {
  return field === '_id' ? 'publicId' : field.charAt(0).toLowerCase() + field.slice(1);
}

function rename(source: Plain, key: (name: string) => string): Plain {
  return Object.fromEntries(
    Object.entries(source).map(([name, value]) => [
      key(name),
      isPlainObject(value) ? rename(value, key) : value,
    ]),
  );
}

export function toDocument(entity: object): Plain {
  return rename(entity as Plain, fieldName);
}

export function fromDocument<T>(document: Plain): T {
  return rename(document, propertyName) as T;
}
