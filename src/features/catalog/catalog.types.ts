export interface ServiceCategory {
  id: string;
  nameFr: string;
  nameEn: string;
}

export interface GarageService {
  id: string;
  code: string;
  categoryId: string;
  categoryIds: string[];
  nameFr: string;
  nameEn: string;
  keywords: string[];
  active: boolean;
  custom: boolean;
  createdAt?: string;
  version?: number;
}

export interface CustomServiceInput {
  categoryId: string;
  nameFr: string;
  nameEn: string;
  keywords?: string[];
}
