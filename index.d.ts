export interface SchemaError { path: string; message: string }
export interface CheckResult<T = any> { valid: boolean; errors: SchemaError[]; value: T; fixes: { path: string; from: any; to: any; removed?: boolean }[] }
export function check<T = any>(value: unknown, schema: any, opts?: { coerce?: boolean; strip?: boolean }): CheckResult<T>;
export function feedback(errors: SchemaError[], opts?: { max?: number }): string;
export function extractJSON(text: string): any;
export function guard<T = any>(callModel: (messages: { role: string; content: string }[]) => Promise<string>, schema: any, opts?: { messages?: { role: string; content: string }[]; maxTries?: number; coerce?: boolean; strip?: boolean }): Promise<{ value: T; attempts: number; fixes: any[] }>;
export default check;
