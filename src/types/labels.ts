export type Label = {
    id: string;
    name: string;
    color: string;
    type: string;
    createTime?: string;
    updateTime?: string;
};

export type LabelsResponse = {
    pageToken?: string;
    rowCount: number;
    labels: Label[];
};
