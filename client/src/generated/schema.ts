// Generated from spec/openapi.yaml by `pnpm generate`. Do not edit.
export interface paths {
    "/workspaces": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List workspaces
         * @description Lists every workspace the authenticated user belongs to.
         */
        get: operations["listWorkspaces"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/workspaces/{workspace_id}/dashboards": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Workspace id. Treat it as opaque. */
                workspace_id: components["parameters"]["WorkspaceId"];
            };
            cookie?: never;
        };
        /**
         * List dashboards
         * @description Lists dashboard metadata, refresh state, and latest aggregation date.
         */
        get: operations["listDashboards"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/workspaces/{workspace_id}/connections": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Workspace id. Treat it as opaque. */
                workspace_id: components["parameters"]["WorkspaceId"];
            };
            cookie?: never;
        };
        /**
         * List connections
         * @description Lists Supabase, API, and MCP connections as lightweight summaries.
         */
        get: operations["listConnections"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/workspaces/{workspace_id}/datasets": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Workspace id. Treat it as opaque. */
                workspace_id: components["parameters"]["WorkspaceId"];
            };
            cookie?: never;
        };
        /**
         * List datasets
         * @description Lists dataset handles without rows.
         */
        get: operations["listDatasets"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/workspaces/{workspace_id}/datasets/{dataset_id}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Workspace id. Treat it as opaque. */
                workspace_id: components["parameters"]["WorkspaceId"];
                /** @description Dataset id. Treat it as opaque. */
                dataset_id: components["parameters"]["DatasetId"];
            };
            cookie?: never;
        };
        /**
         * Get a dataset
         * @description Gets one dataset's complete metadata handle and column profiles.
         */
        get: operations["getDataset"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/workspaces/{workspace_id}/datasets/{dataset_id}/refresh": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Workspace id. Treat it as opaque. */
                workspace_id: components["parameters"]["WorkspaceId"];
                /** @description Dataset id. Treat it as opaque. */
                dataset_id: components["parameters"]["DatasetId"];
            };
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Refresh a dataset
         * @description Re-executes the stored dataset definition and replaces its current rows.
         *
         *     This runs the real source. It may incur compute or source usage, and
         *     API POST or MCP-backed sources may have effects on the connected system.
         *     Do not retry automatically after an ambiguous failure.
         */
        post: operations["refreshDataset"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/workspaces/{workspace_id}/connections/supabase/{connection_id}/monitoring": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Workspace id. Treat it as opaque. */
                workspace_id: components["parameters"]["WorkspaceId"];
                /** @description Supabase connection id. Treat it as opaque. */
                connection_id: components["parameters"]["ConnectionId"];
            };
            cookie?: never;
        };
        /**
         * Get project health
         * @description The project's health at a glance: grade, category scores, open findings
         *     and recent checks.
         *
         *     Reads the latest stored check and does not start a new one. Health and
         *     performance are checked hourly; security, indexing, errors and capacity
         *     daily. Restricted to workspace owners and admins. Dreambase marks its
         *     observability tools experimental.
         */
        get: operations["getSupabaseMonitoring"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/workspaces/{workspace_id}/connections/supabase/{connection_id}/health-reports": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Workspace id. Treat it as opaque. */
                workspace_id: components["parameters"]["WorkspaceId"];
                /** @description Supabase connection id. Treat it as opaque. */
                connection_id: components["parameters"]["ConnectionId"];
            };
            cookie?: never;
        };
        /**
         * List health reports
         * @deprecated
         * @description Lists recent health reports for a Supabase connection.
         *
         *     Marked deprecated by this project; see `createHealthReport`.
         */
        get: operations["listHealthReports"];
        put?: never;
        /**
         * Start a health report
         * @deprecated
         * @description Starts a Supabase Health Report.
         *
         *     Marked deprecated by this project, not by the API reference. The
         *     reference lists this endpoint as live, but the 28 October 2026
         *     changelog says "Health Reports are replaced" by Observability checks.
         *     Prefer `getSupabaseMonitoring`.
         */
        post: operations["createHealthReport"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/workspaces/{workspace_id}/connections/supabase/{connection_id}/health-reports/{report_id}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Workspace id. Treat it as opaque. */
                workspace_id: components["parameters"]["WorkspaceId"];
                /** @description Supabase connection id. Treat it as opaque. */
                connection_id: components["parameters"]["ConnectionId"];
                /** @description Health report id. Treat it as opaque. */
                report_id: string;
            };
            cookie?: never;
        };
        /**
         * Get a health report
         * @deprecated
         * @description Gets one health report. Poll until `completed` to read metrics, measured
         *     scores, grade, insights, and recommendations. Dreambase's MCP docs say
         *     this usually takes a minute or two.
         *
         *     Marked deprecated by this project; see `createHealthReport`.
         */
        get: operations["getHealthReport"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        Error: {
            /** @description What went wrong. The name is documented; its type is not. */
            error: string;
            /** @description Stable error code. Handle unknown values: only five are documented. */
            code: string;
            /** @description Optional extra context. Its shape is not documented. */
            details?: unknown;
        };
        /** @description Pass as `cursor` to get the next page. Absent on the last page. A short page is not necessarily the last one. */
        NextCursor: string;
        WorkspaceList: {
            /** @description Assumed name. The docs do not name the array. */
            data: components["schemas"]["Workspace"][];
            nextCursor?: components["schemas"]["NextCursor"];
        };
        Workspace: {
            /** @description Assumed name for the workspace id. */
            id: string;
            /** @description Assumed. The docs do not list workspace properties. */
            name?: string;
        };
        DashboardList: {
            /** @description Assumed name. The docs do not name the array. */
            data: components["schemas"]["Dashboard"][];
            nextCursor?: components["schemas"]["NextCursor"];
        };
        Dashboard: {
            /** @description Assumed name for the dashboard id. */
            id: string;
            /** @description Assumed name for the dashboard title. */
            name?: string;
            /** @description Assumed name and values. The docs say the list includes refresh state. */
            refreshState?: string;
            /**
             * Format: date
             * @description Assumed name and format. The docs say the list includes the latest aggregation date.
             */
            latestAggregationDate?: string | null;
        };
        ConnectionList: {
            /** @description Assumed name. The docs do not name the array. */
            data: components["schemas"]["Connection"][];
            nextCursor?: components["schemas"]["NextCursor"];
        };
        Connection: {
            /** @description Assumed name for the connection id. */
            id: string;
            /** @description Assumed. The docs do not list connection properties. */
            name?: string;
            /** @description Assumed to mirror the `type` query parameter. The docs name three kinds, but not their values. */
            type?: string;
        };
        DatasetList: {
            /** @description Assumed name. The docs do not name the array. */
            data: components["schemas"]["Dataset"][];
            nextCursor?: components["schemas"]["NextCursor"];
        };
        Dataset: {
            /** @description Assumed name. The docs say handles include a dataset id. */
            id: string;
            /** @description Assumed spelling. The docs say handles include a name. */
            name?: string;
            /** @description Assumed spelling. The docs say handles include columns. */
            columns?: components["schemas"]["DatasetColumn"][];
            /** @description Assumed name. The docs say handles include a row count. */
            rowCount?: number;
            /**
             * Format: date-time
             * @description Assumed name and format. The docs say handles include expiry, and that durable datasets have none.
             */
            expiresAt?: string | null;
            /** @description False for legacy datasets that need a dashboard refresh before their rows can be queried. */
            queryable?: boolean;
        };
        DatasetColumn: {
            /** @description Assumed name for the column name. */
            name: string;
            /** @description Assumed. The MCP docs mention a column schema. */
            type?: string;
            /** @description Assumed name. The docs say a single dataset includes per-column profile statistics, but not which ones. */
            profile?: {
                [key: string]: unknown;
            };
        };
        Monitoring: {
            /** @description Assumed name and range. The docs describe a project score. Null is assumed to mean not measured. */
            score?: number | null;
            /** @description Assumed name. The docs say projects are graded A through F. Null is assumed to mean not measured. */
            grade?: string | null;
            /**
             * Format: date-time
             * @description Assumed. When the latest check ran.
             */
            checkedAt?: string | null;
            /** @description Assumed name and layout. The docs say category scores are included. */
            categoryScores?: components["schemas"]["CategoryScores"];
            /** @description Assumed name. The docs say open findings are included. */
            findings?: components["schemas"]["Finding"][];
            /** @description Assumed name. The docs say recent checks are included. */
            recentChecks?: components["schemas"]["HealthCheck"][];
            /** @description Assumed name and layout. The docs say the detail view adds history. */
            history?: components["schemas"]["HealthCheck"][];
        };
        /** @description Scores by category. A missing category was not measured, which is not the same as scoring zero. */
        CategoryScores: {
            /** @description Assumed key. The docs name this category, not its key. */
            security?: number | null;
            /** @description Assumed key. The docs name this category, not its key. */
            performance?: number | null;
            /** @description Assumed key. The docs name this category, not its key. */
            indexing?: number | null;
            /** @description Assumed key. The docs name this category, not its key. */
            errors?: number | null;
            /** @description Assumed key. The docs name this category, not its key. */
            capacity?: number | null;
        };
        Finding: {
            /** @description Identifies the finding. Other REST tools take it as `key`. */
            key?: string;
            /** @description Assumed to mirror the documented `category` filter. */
            category?: string;
            /** @description Assumed values. The docs describe critical findings, warnings and minor notes, but not how they are written. */
            severity?: string;
            /** @description Assumed. A short summary of what was found. */
            title?: string;
        };
        HealthCheck: {
            /**
             * Format: date-time
             * @description Assumed. When the check ran.
             */
            checkedAt?: string;
            /** @description Assumed name. The docs describe one score per check. */
            score?: number | null;
            /** @description Assumed name. The docs describe one grade per check. */
            grade?: string | null;
        };
        HealthReportList: {
            /** @description Assumed name. The docs do not name the array. */
            data: components["schemas"]["HealthReport"][];
            nextCursor?: components["schemas"]["NextCursor"];
        };
        HealthReport: {
            /** @description Assumed name. The docs say a report id is returned. */
            id: string;
            /** @description `generating` until the report is `completed`. No failure status is documented, so treat any other value as terminal. */
            status: string;
            /**
             * Format: date-time
             * @description Assumed. When the report was started.
             */
            createdAt?: string;
            /** @description Assumed range. 0 means nothing was measured, not a failing database. */
            grade?: number;
            /** @description Assumed layout. The docs say measured scores are included. */
            scores?: components["schemas"]["HealthReportScores"];
            /** @description Assumed layout. The docs say metrics are included. */
            metrics?: {
                [key: string]: unknown;
            };
            /** @description Assumed to be text. The docs say insights are included. */
            insights?: string[];
            /** @description Assumed layout. The docs say recommendations are included. */
            recommendations?: components["schemas"]["Recommendation"][];
        };
        /** @description Scores by area. A missing score was not measured, which is not the same as scoring zero. */
        HealthReportScores: {
            /** @description Assumed key. A Dreambase guide names this sub-score. */
            rls?: number;
            /** @description Assumed key. A Dreambase guide names this sub-score. */
            dataApis?: number;
            /** @description Assumed key. A Dreambase guide names this sub-score. */
            indexing?: number;
            /** @description Assumed key. A Dreambase guide names this sub-score. */
            errors?: number;
            /** @description Assumed key. A Dreambase guide names this sub-score. */
            queries?: number;
        };
        Recommendation: {
            /** @description Assumed. What to fix. */
            title?: string;
            /** @description Assumed name and values. A Dreambase guide describes a prioritized fix list. */
            priority?: string;
        };
    };
    responses: {
        /** @description The request was invalid (`VALIDATION_ERROR`). */
        BadRequest: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                /**
                 * @example {
                 *       "error": "limit must be a positive integer",
                 *       "code": "VALIDATION_ERROR"
                 *     }
                 */
                "application/json": components["schemas"]["Error"];
            };
        };
        /** @description The token is missing, invalid or expired (`UNAUTHENTICATED`). */
        Unauthenticated: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                /**
                 * @example {
                 *       "error": "A valid access token is required",
                 *       "code": "UNAUTHENTICATED"
                 *     }
                 */
                "application/json": components["schemas"]["Error"];
            };
        };
        /** @description The token lacks a scope, or the user's workspace role does not allow this (`FORBIDDEN`). */
        Forbidden: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                /**
                 * @example {
                 *       "error": "You do not have access to this resource",
                 *       "code": "FORBIDDEN"
                 *     }
                 */
                "application/json": components["schemas"]["Error"];
            };
        };
        /** @description The resource does not exist or is not visible to this user (`NOT_FOUND`). */
        NotFound: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                /**
                 * @example {
                 *       "error": "Resource not found",
                 *       "code": "NOT_FOUND"
                 *     }
                 */
                "application/json": components["schemas"]["Error"];
            };
        };
        /** @description The request conflicts with an operation already in progress (`CONFLICT`). */
        Conflict: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                /**
                 * @example {
                 *       "error": "An operation is already in progress",
                 *       "code": "CONFLICT"
                 *     }
                 */
                "application/json": components["schemas"]["Error"];
            };
        };
        /** @description Assumed. The docs do not mention rate limits, a 429 status, or a Retry-After header. */
        TooManyRequests: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                /**
                 * @example {
                 *       "error": "Too many requests",
                 *       "code": "RATE_LIMITED"
                 *     }
                 */
                "application/json": components["schemas"]["Error"];
            };
        };
        /** @description Assumed to use the same error envelope as other failures. */
        UnexpectedError: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                /**
                 * @example {
                 *       "error": "Something went wrong",
                 *       "code": "INTERNAL_ERROR"
                 *     }
                 */
                "application/json": components["schemas"]["Error"];
            };
        };
    };
    parameters: {
        /** @description Workspace id. Treat it as opaque. */
        WorkspaceId: string;
        /** @description Supabase connection id. Treat it as opaque. */
        ConnectionId: string;
        /** @description Dataset id. Treat it as opaque. */
        DatasetId: string;
        /** @description Maximum items per page. A page may hold fewer because responses also have a 32 KiB budget. The default and maximum are not documented. */
        Limit: number;
        /** @description The `nextCursor` value from the previous page. */
        Cursor: string;
        /** @description Assumed to work here. The reference says list endpoints are keyset-paginated, but does not list `limit` for this one. */
        LimitInferred: number;
        /** @description Assumed to work here. The reference says list endpoints are keyset-paginated, but does not list `cursor` for this one. */
        CursorInferred: string;
    };
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    listWorkspaces: {
        parameters: {
            query?: {
                /** @description Assumed to work here. The reference says list endpoints are keyset-paginated, but does not list `limit` for this one. */
                limit?: components["parameters"]["LimitInferred"];
                /** @description Assumed to work here. The reference says list endpoints are keyset-paginated, but does not list `cursor` for this one. */
                cursor?: components["parameters"]["CursorInferred"];
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Assumed status and envelope for a page of workspaces. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["WorkspaceList"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthenticated"];
            403: components["responses"]["Forbidden"];
            429: components["responses"]["TooManyRequests"];
            default: components["responses"]["UnexpectedError"];
        };
    };
    listDashboards: {
        parameters: {
            query?: {
                /** @description Maximum items per page. A page may hold fewer because responses also have a 32 KiB budget. The default and maximum are not documented. */
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` value from the previous page. */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path: {
                /** @description Workspace id. Treat it as opaque. */
                workspace_id: components["parameters"]["WorkspaceId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Assumed status and envelope for a page of dashboards. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DashboardList"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthenticated"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            429: components["responses"]["TooManyRequests"];
            default: components["responses"]["UnexpectedError"];
        };
    };
    listConnections: {
        parameters: {
            query?: {
                /** @description Narrows the connection kind. The parameter is documented, but its accepted values are not. `supabase`, `api` and `mcp` are guesses based on the kinds the docs name. */
                type?: string;
                /** @description Assumed to work here. The reference says list endpoints are keyset-paginated, but does not list `limit` for this one. */
                limit?: components["parameters"]["LimitInferred"];
                /** @description Assumed to work here. The reference says list endpoints are keyset-paginated, but does not list `cursor` for this one. */
                cursor?: components["parameters"]["CursorInferred"];
            };
            header?: never;
            path: {
                /** @description Workspace id. Treat it as opaque. */
                workspace_id: components["parameters"]["WorkspaceId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Assumed status and envelope for a page of connections. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ConnectionList"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthenticated"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            429: components["responses"]["TooManyRequests"];
            default: components["responses"]["UnexpectedError"];
        };
    };
    listDatasets: {
        parameters: {
            query?: {
                /** @description Maximum items per page. A page may hold fewer because responses also have a 32 KiB budget. The default and maximum are not documented. */
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` value from the previous page. */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path: {
                /** @description Workspace id. Treat it as opaque. */
                workspace_id: components["parameters"]["WorkspaceId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Assumed status and envelope for a page of datasets. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DatasetList"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthenticated"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            429: components["responses"]["TooManyRequests"];
            default: components["responses"]["UnexpectedError"];
        };
    };
    getDataset: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Workspace id. Treat it as opaque. */
                workspace_id: components["parameters"]["WorkspaceId"];
                /** @description Dataset id. Treat it as opaque. */
                dataset_id: components["parameters"]["DatasetId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Assumed status, with the dataset as a bare object. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Dataset"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthenticated"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            429: components["responses"]["TooManyRequests"];
            default: components["responses"]["UnexpectedError"];
        };
    };
    refreshDataset: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Workspace id. Treat it as opaque. */
                workspace_id: components["parameters"]["WorkspaceId"];
                /** @description Dataset id. Treat it as opaque. */
                dataset_id: components["parameters"]["DatasetId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Assumed status and body. The docs don't say whether refresh is synchronous or what it returns; this assumes the updated handle. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Dataset"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthenticated"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            429: components["responses"]["TooManyRequests"];
            default: components["responses"]["UnexpectedError"];
        };
    };
    getSupabaseMonitoring: {
        parameters: {
            query?: {
                /** @description Set to `detail` to add history over `range`. Omit it for the summary. */
                view?: "detail";
                /** @description How much history the detail view covers. */
                range?: "7D" | "30D" | "90D";
                /** @description Reads the project as it was at an earlier time. The parameter is documented, but its format is not. This assumes RFC 3339. */
                asOf?: string;
            };
            header?: never;
            path: {
                /** @description Workspace id. Treat it as opaque. */
                workspace_id: components["parameters"]["WorkspaceId"];
                /** @description Supabase connection id. Treat it as opaque. */
                connection_id: components["parameters"]["ConnectionId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Assumed status and body layout. The docs list what is returned, but not the property names. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Monitoring"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthenticated"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            429: components["responses"]["TooManyRequests"];
            default: components["responses"]["UnexpectedError"];
        };
    };
    listHealthReports: {
        parameters: {
            query?: {
                /** @description Maximum items per page. A page may hold fewer because responses also have a 32 KiB budget. The default and maximum are not documented. */
                limit?: components["parameters"]["Limit"];
                /** @description The `nextCursor` value from the previous page. */
                cursor?: components["parameters"]["Cursor"];
            };
            header?: never;
            path: {
                /** @description Workspace id. Treat it as opaque. */
                workspace_id: components["parameters"]["WorkspaceId"];
                /** @description Supabase connection id. Treat it as opaque. */
                connection_id: components["parameters"]["ConnectionId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Assumed status and envelope for a page of reports. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HealthReportList"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthenticated"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            429: components["responses"]["TooManyRequests"];
            default: components["responses"]["UnexpectedError"];
        };
    };
    createHealthReport: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Workspace id. Treat it as opaque. */
                workspace_id: components["parameters"]["WorkspaceId"];
                /** @description Supabase connection id. Treat it as opaque. */
                connection_id: components["parameters"]["ConnectionId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Accepted, with a report id and `generating` status. */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HealthReport"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthenticated"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            429: components["responses"]["TooManyRequests"];
            default: components["responses"]["UnexpectedError"];
        };
    };
    getHealthReport: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Workspace id. Treat it as opaque. */
                workspace_id: components["parameters"]["WorkspaceId"];
                /** @description Supabase connection id. Treat it as opaque. */
                connection_id: components["parameters"]["ConnectionId"];
                /** @description Health report id. Treat it as opaque. */
                report_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Assumed status, with the report as a bare object. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HealthReport"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthenticated"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            429: components["responses"]["TooManyRequests"];
            default: components["responses"]["UnexpectedError"];
        };
    };
}
