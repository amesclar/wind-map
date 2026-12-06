/** A value the app contributes to the report: a map zoom, a selected model, anything. */
export type ExtraField = string | number | null;

/** Everything the copied report is built from. */
export interface VersionInfo {
  app_name: string;
  app_version: string;
  timezone: string;
  user_agent: string;
  /** Rendered after the version line, in the order given, as `<label>: <value>`. */
  extra?: Record<string, ExtraField>;
}
