import { createContext, use } from 'react';

export const RouteParamsContext = createContext<Record<string, string>>({});

/** The `:name` segments of the matched route, for example `useParams().planId`. */
export function useParams(): Record<string, string> {
  return use(RouteParamsContext);
}
