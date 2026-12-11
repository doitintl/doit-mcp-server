import { type ZodTypeAny, z } from "zod";

export type JsonSchema = {
    type?: string | string[];
    format?: string;
    enum?: unknown[];
    items?: JsonSchema;
    properties?: Record<string, JsonSchema>;
    required?: string[];
    description?: string;
    nullable?: boolean;
    oneOf?: JsonSchema[];
    anyOf?: JsonSchema[];
    allOf?: JsonSchema[];
    additionalProperties?: boolean | JsonSchema;
    minimum?: number;
    maximum?: number;
    minLength?: number;
    maxLength?: number;
    pattern?: string;
};

function isStringEnum(values: unknown[]): values is string[] {
    return values.every((value) => typeof value === "string");
}

function unionOf(schemas: JsonSchema[]): ZodTypeAny {
    const zodTypes = schemas.map(schemaToZod);
    if (zodTypes.length === 1) {
        return zodTypes[0];
    }
    return z.union(zodTypes as [ZodTypeAny, ZodTypeAny, ...ZodTypeAny[]]);
}

function normalizeSchemaType(type: JsonSchema["type"]): { primaryType?: string; types?: string[]; nullable: boolean } {
    if (!Array.isArray(type)) {
        return { primaryType: type, nullable: false };
    }
    const nullable = type.includes("null");
    const nonNullTypes = [...new Set(type.filter((entry) => entry !== "null"))];
    if (nonNullTypes.length === 0) {
        return nullable ? { primaryType: "null", nullable: false } : { primaryType: undefined, nullable: false };
    }
    if (nonNullTypes.length === 1) {
        return { primaryType: nonNullTypes[0], nullable };
    }
    return { types: nonNullTypes, nullable };
}

export function schemaToZod(schema: JsonSchema | undefined): ZodTypeAny {
    if (!schema) {
        return z.unknown();
    }

    let zodType: ZodTypeAny;

    const { primaryType, types: unionTypes, nullable: typeIncludesNull } = normalizeSchemaType(schema.type);
    const enumIncludesNull = Boolean(schema.enum?.includes(null));
    const nonNullEnum = schema.enum?.filter((value) => value !== null);
    const isBinaryFile = primaryType === "string" && schema.format === "binary";

    if (schema.oneOf && schema.oneOf.length > 0) {
        zodType = unionOf(schema.oneOf);
    } else if (schema.anyOf && schema.anyOf.length > 0) {
        zodType = unionOf(schema.anyOf);
    } else if (schema.allOf && schema.allOf.length > 0) {
        zodType = schema.allOf.map(schemaToZod).reduce((merged, next) => z.intersection(merged, next));
    } else if (
        nonNullEnum &&
        isStringEnum(nonNullEnum) &&
        nonNullEnum.length > 0 &&
        (!unionTypes || unionTypes.length <= 1)
    ) {
        zodType = z.enum(nonNullEnum as [string, ...string[]]);
    } else if (enumIncludesNull && nonNullEnum?.length === 0) {
        zodType = z.null();
    } else if (unionTypes && unionTypes.length > 1) {
        const { description: _description, nullable: _nullable, enum: _enum, ...branchSchema } = schema;
        zodType = unionOf(unionTypes.map((entry) => ({ ...branchSchema, type: entry })));
    } else if (primaryType === "null") {
        zodType = z.null();
    } else if (primaryType === "string") {
        let stringType = z.string();
        if (schema.minLength !== undefined) {
            stringType = stringType.min(schema.minLength);
        }
        if (schema.maxLength !== undefined) {
            stringType = stringType.max(schema.maxLength);
        }
        if (schema.pattern !== undefined) {
            stringType = stringType.regex(new RegExp(schema.pattern));
        }
        zodType = stringType;
    } else if (primaryType === "number" || primaryType === "integer") {
        let numberType = z.number();
        if (schema.minimum !== undefined) {
            numberType = numberType.min(schema.minimum);
        }
        if (schema.maximum !== undefined) {
            numberType = numberType.max(schema.maximum);
        }
        zodType = numberType;
    } else if (primaryType === "boolean") {
        zodType = z.boolean();
    } else if (primaryType === "array") {
        zodType = z.array(schemaToZod(schema.items));
    } else if (primaryType === "object" && schema.properties) {
        const shape: Record<string, ZodTypeAny> = {};
        for (const [key, propSchema] of Object.entries(schema.properties)) {
            const propType = schemaToZod(propSchema);
            shape[key] = schema.required?.includes(key) ? propType : propType.optional();
        }
        const objectType = z.object(shape);
        zodType =
            schema.additionalProperties === false
                ? objectType.strict()
                : typeof schema.additionalProperties === "object"
                  ? objectType.catchall(schemaToZod(schema.additionalProperties))
                  : objectType;
    } else if (primaryType === "object") {
        zodType =
            typeof schema.additionalProperties === "object"
                ? z.record(z.string(), schemaToZod(schema.additionalProperties))
                : z.record(z.string(), z.unknown());
    } else {
        zodType = z.unknown();
    }

    if (isBinaryFile) {
        zodType = zodType.describe(
            schema.description
                ? `${schema.description} (base64-encoded file content)`
                : "Base64-encoded file content to upload"
        );
    } else if (schema.description) {
        zodType = zodType.describe(schema.description);
    }

    if (schema.nullable || typeIncludesNull || enumIncludesNull) {
        zodType = zodType.nullable();
    }

    return zodType;
}
