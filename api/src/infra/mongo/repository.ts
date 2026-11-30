import { randomUUID } from 'node:crypto';
import type { Collection, Db, Document, Filter, Sort } from 'mongodb';
import type { BaseEntity, NewEntity, PagedList } from '../../domain/entities.js';
import { fieldName, fromDocument, toDocument } from './mapping.js';

type StoredDocument = Document & { _id: string };

export interface PageRequest {
  page: number;
  quantity: number;
}

export class Repository<T extends BaseEntity> {
  readonly collection: Collection<StoredDocument>;

  constructor(db: Db, name: string) {
    this.collection = db.collection<StoredDocument>(name);
  }

  async add(values: NewEntity<T>): Promise<T> {
    const now = new Date();
    const entity = { ...values, publicId: randomUUID(), createdAt: now, lastUpdated: now } as T;

    await this.collection.insertOne(toDocument(entity) as StoredDocument);

    return entity;
  }

  async update(entity: T): Promise<void> {
    entity.lastUpdated = new Date();

    await this.collection.replaceOne(
      { _id: entity.publicId },
      toDocument(entity) as StoredDocument,
    );
  }

  async delete(publicId: string): Promise<boolean> {
    const result = await this.collection.deleteOne({ _id: publicId });

    return result.deletedCount > 0;
  }

  getById(publicId: string): Promise<T | null> {
    return this.findOne({ _id: publicId });
  }

  async findOne(filter: Filter<StoredDocument>): Promise<T | null> {
    const document = await this.collection.findOne(filter);

    return document ? fromDocument<T>(document) : null;
  }

  async find(filter: Filter<StoredDocument> = {}, sort: Sort = {}): Promise<T[]> {
    const documents = await this.collection.find(filter).sort(sort).toArray();

    return documents.map((document) => fromDocument<T>(document));
  }

  async paginate(
    filter: Filter<StoredDocument>,
    { page, quantity }: PageRequest,
    sort: Sort = { [fieldName('createdAt')]: 1 },
  ): Promise<PagedList<T>> {
    const [documents, count] = await Promise.all([
      this.collection
        .find(filter)
        .sort(sort)
        .skip((page - 1) * quantity)
        .limit(quantity)
        .toArray(),
      this.collection.countDocuments(filter),
    ]);

    return { items: documents.map((document) => fromDocument<T>(document)), count };
  }
}

/** Case insensitive "contains". The term is escaped, so it is never evaluated as a pattern. */
export function contains(term: string): RegExp {
  return new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
}
