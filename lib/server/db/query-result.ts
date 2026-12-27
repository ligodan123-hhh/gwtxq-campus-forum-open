type QueryRowsResult<Row> =
  | readonly Row[]
  | {
      rows: readonly Row[];
    };

export function queryRows<Row>(result: QueryRowsResult<Row>): readonly Row[] {
  return Array.isArray(result)
    ? result
    : (result as { rows: readonly Row[] }).rows;
}
