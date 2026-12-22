// A listing's layout, in the URL: cards by default, one table under
// `?layout=table`. Read by the server render and the listing driver alike, so
// both ask for the same rows.

export const isTableLayout = (sp: { get(name: string): string | null }): boolean => sp.get("layout") === "table";

/** The key of the rows on screen: the selection's, marked where they are the table's. */
export const layoutKey = (key: string, table: boolean): string => (table ? `${key}#table` : key);
