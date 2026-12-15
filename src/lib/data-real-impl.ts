import type { DataApi } from "./types";
const nope = async (): Promise<never> => { throw new Error("not implemented yet"); };
export const getDashboard: DataApi["getDashboard"] = nope; export const getTrades: DataApi["getTrades"] = nope;
export const getTrade: DataApi["getTrade"] = nope; export const getNews: DataApi["getNews"] = nope;
export const getTicker: DataApi["getTicker"] = nope; export const getAgentEvents: DataApi["getAgentEvents"] = nope;
export const getWorkflow: DataApi["getWorkflow"] = nope; export const getChart: DataApi["getChart"] = nope;
export const getOrders: DataApi["getOrders"] = nope; export const getSkipped: DataApi["getSkipped"] = nope;
export const getCosts: DataApi["getCosts"] = nope; export const getLearning: DataApi["getLearning"] = nope;
export const getRubrics: DataApi["getRubrics"] = nope; export const getHealth: DataApi["getHealth"] = nope;
