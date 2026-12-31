// Search diagrams and components — POST /clouddiagrams/v1/scheme/search
export type CloudDiagramSchemeSearchItem = {
    _id: string;
    type: string;
    account_name?: string;
    scheme_id?: string;
    ss_id?: string;
    scheme?: string;
    status?: string;
    name?: string;
};

export type CloudDiagramComponentSearchItem = {
    _id: string;
    type: string;
    account_name?: string;
    icon?: string;
    color?: string;
    scheme_id?: string;
    ss_id?: string;
    name?: string;
    node_type?: string;
    group_type?: string;
    props?: {
        service_type?: string;
        [key: string]: unknown;
    };
};

export type SearchCloudDiagramsResponse = {
    scheme?: CloudDiagramSchemeSearchItem[];
    component?: CloudDiagramComponentSearchItem[];
    prop?: CloudDiagramComponentSearchItem[];
};

// Get diagram cost snapshot — GET /clouddiagrams/v1/statussheet/{id}/costs
export type CloudDiagramCostResource = {
    id: string;
    name: string;
    type: string;
    amount: number;
};

export type CloudDiagramCostByService = {
    service: string;
    amount: number;
};

export type CloudDiagramCostTrendBucket = {
    bucketStart: string;
    amount: number;
};

export type CloudDiagramCostSnapshot = {
    diagramId: string;
    currency: string;
    timeRange: {
        startDate: string;
        endDate: string;
        interval: string;
    };
    total: number;
    trendingPct: number | null;
    topResources: CloudDiagramCostResource[];
    byService: CloudDiagramCostByService[];
    trend: CloudDiagramCostTrendBucket[];
};

// Get resource relationships — GET /clouddiagrams/v1/statussheet/{id}/resources/{rid}/relationships
export type CloudDiagramRelationshipNode = {
    id: string;
    type: string;
    name: string;
    serviceType?: string;
};

export type CloudDiagramRelation = CloudDiagramRelationshipNode & {
    relation: "downstream" | "upstream" | "group_member" | "group_parent";
    hops: number;
};

export type CloudDiagramResourceRelationshipsResponse = {
    anchor: CloudDiagramRelationshipNode;
    direction: "downstream" | "upstream" | "both";
    depth: "direct" | "transitive";
    kind: "edges" | "group_members" | "both";
    relations: CloudDiagramRelation[];
    truncated: boolean;
};

// Get diagram components — POST /clouddiagrams/v1/scheme/get
export type CloudDiagramSchemeStatussheetInfo = {
    _id: string;
    ssid?: string;
    account_name?: string;
    [key: string]: unknown;
};

export type CloudDiagramScheme = {
    _id: string;
    name?: string;
    type?: "application" | "infrastructure" | "network" | "template";
    account_name?: string;
    statussheet?: CloudDiagramSchemeStatussheetInfo[];
};

export type CloudDiagramStatussheetComponents = {
    statussheet: { _id: string; [key: string]: unknown };
    node?: Record<string, Record<string, unknown>>;
    element?: Record<string, Record<string, unknown>>;
    group?: Record<string, Record<string, unknown>>;
    link?: Record<string, Record<string, unknown>>;
    attachment?: Record<string, Record<string, unknown>>;
    combiner?: Record<string, Record<string, unknown>>;
    note?: Record<string, Record<string, unknown>>;
};

export type GetCloudDiagramComponentsResponse = {
    scheme?: Record<string, CloudDiagramScheme>;
    statussheet?: Record<string, CloudDiagramStatussheetComponents>;
};
