export type LabelInfo = {
    id: string;
    name: string;
};

export type Annotation = {
    id: string;
    content: string;
    timestamp: string;
    reports?: string[];
    labels?: LabelInfo[];
    createTime?: string;
    updateTime?: string;
};

export type AnnotationsResponse = {
    pageToken?: string;
    rowCount: number;
    annotations: Annotation[];
};
