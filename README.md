# llm-schema-check

Validate LLM JSON output against a JSON Schema with plain-English errors, auto-fix common mistakes, and a retry loop that sends the errors back to the model.

Zero dependencies. ESM, with TypeScript types. Node 18+.

```sh
npm install llm-schema-check
```

## Usage

```js
import check, { guard, feedback } from "llm-schema-check";

const schema = { type: "object", required: ["name", "age"], properties: { name: { type: "string" }, age: { type: "integer", minimum: 0 } } };

check({ name: "Ana", age: "31" }, schema, { coerce: true });   // valid, value.age === 31, fixes listed
check({ age: -1 }, schema).errors;                             // [{ path: "$.name", message: "is required but missing" }, ...]

// Ask, validate, and retry with feedback until the answer is right
const { value } = await guard(async (messages) => (await callModel(messages)).text, schema, {
  messages: [{ role: "user", content: "Extract the person from: Ana is 31" }],
  maxTries: 3,
});
```

`coerce` fixes harmless mistakes (`"31"` to `31`, single value to array, `"PRO"` to `"pro"`, defaults). `strip` removes fields the schema does not allow. `feedback(errors)` makes the message you send back to the model. Supports type, enum, const, properties, required, additionalProperties, items, min/max, length, pattern, format (email, uri, uuid, date, date-time), anyOf/oneOf/allOf and nullable.

## License

MIT, by Ahmad Hassan Khan (Hassan AI Labs).
