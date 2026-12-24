import logger from "@/helpers/logger.js";
import mongoose, { ConnectOptions, QueryFilter, HydratedDocument, Model, QueryOptions, UpdateQuery } from "mongoose";
import IDatabaseAdapter from "./IDatabaseAdapter.js";

export default class MongooseAdapter extends IDatabaseAdapter<
	Model<any>,
	QueryFilter<any>,
	UpdateQuery<any>,
	QueryOptions,
	any
> {
	options: ConnectOptions;
	uri: string;

	constructor(uri: string, options: ConnectOptions = {}) {
		super();

		if (!uri) throw new Error("MongooseAdapter: URI is required");
		this.options = options;
		this.uri = uri;
	}

	async connect() {
		await mongoose.connect(this.uri, this.options);
		logger.info("Database connected");
	}

	async disconnect() {
		await mongoose.disconnect();
		logger.warn("Database disconnected");
	}

	async updateOne<TSchema extends {}>(
		model: Model<TSchema>,
		filter: QueryFilter<TSchema>,
		update: UpdateQuery<TSchema>,
		options = {},
	) {
		return await model.updateOne(filter, update, { runValidators: true, ...options }).exec();
	}

	async deleteOne<TSchema extends {}>(model: Model<TSchema>, filter: QueryFilter<TSchema>) {
		return await model.deleteOne(filter).exec();
	}

	async findOneOrCreate<TSchema extends {}, TDoc extends HydratedDocument<TSchema> = HydratedDocument<TSchema>>(
		model: Model<TSchema>,
		filter: QueryFilter<TSchema>,
	): Promise<TDoc> {
		const existing = await model.findOne(filter);
		if (existing) return existing as TDoc;

		try {
			// Callers only pass plain equality filters like { id, guildID }, so the filter is also the new document
			return (await model.create(filter as Partial<TSchema>)) as unknown as TDoc;
		} catch (error) {
			// A parallel call created the same document first, the unique index rejected ours
			if ((error as { code?: number }).code !== 11000) throw error;

			return (await model.findOne(filter)) as TDoc;
		}
	}
}
