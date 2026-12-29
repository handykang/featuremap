interface ScreenList {
  flows: Array<{ cards: Array<{ id: string; views?: Record<string, object | null> | undefined }> }>
}
export declare function readEarlierMap(file: string): Promise<ScreenList | null>
export declare function leaveOutNewScreens<T extends ScreenList>(map: T, earlierMap: ScreenList | null): { map: T; newScreens: string[] }
