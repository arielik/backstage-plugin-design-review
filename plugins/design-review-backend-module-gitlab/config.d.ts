export interface Config {
  designReview?: {
    /** GitLab groups whose open merge requests are read. */
    gitlab?: Array<{
      /** Host of an entry under integrations.gitlab. */
      host: string;
      /** Full path of the group. Projects in subgroups are included. */
      group: string;
      /**
       * A token that can only read: scope read_api, role Reporter.
       * @visibility secret
       */
      token: string;
    }>;
  };
}
