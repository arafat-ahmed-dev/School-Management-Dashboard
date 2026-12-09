"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Separator } from "@/components/ui/separator";
import Image from "next/image";

export interface FilterOption {
  label: string;
  value: string;
  default?: string;
}

export interface FilterGroup {
  title: string;
  key?: string;
  options: FilterOption[];
  default?: string;
}

interface FilterPopoverProps {
  filterGroups: FilterGroup[];
}

export function FilterPopover({ filterGroups }: FilterPopoverProps) {
  const [open, setOpen] = useState(false);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const router = useRouter();

  const getParamKey = (group: FilterGroup) =>
    group.key || group.title.toLowerCase();

  const loadFiltersFromUrl = () => {
    const query = new URLSearchParams(window.location.search);
    const initialFilters = filterGroups.reduce((acc, group) => {
      const paramKey = getParamKey(group);
      acc[group.title] =
        query.get(paramKey) ??
        group.options.find((option) => option.default)?.value ??
        "";
      return acc;
    }, {} as Record<string, string>);
    setFilters(initialFilters);
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      loadFiltersFromUrl();
    }
    setOpen(nextOpen);
  };

  const handleApplyFilters = () => {
    const params = new URLSearchParams(window.location.search);
    filterGroups.forEach((group) => {
      const key = getParamKey(group);
      const value = filters[group.title];
      if (value) {
        params.set(key, value);
      } else {
        params.delete(key);
      }
    });
    params.set("page", "1");
    router.push(`${window.location.pathname}?${params}`);
    setOpen(false);
  };

  const handleReset = () => {
    const resetFilters = filterGroups.reduce((acc, group) => {
      acc[group.title] = "";
      return acc;
    }, {} as Record<string, string>);
    setFilters(resetFilters);
    const params = new URLSearchParams(window.location.search);
    filterGroups.forEach((group) => params.delete(getParamKey(group)));
    params.set("page", "1");
    router.push(`${window.location.pathname}?${params}`);
    setOpen(false);
  };

  const handleFilterChange = (groupTitle: string, value: string) => {
    setFilters(prev => ({ ...prev, [groupTitle]: value }));
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Filter list"
          className="flex size-8 items-center justify-center rounded-full bg-aamYellow"
        >
          <Image src="/filter.png" alt="" width={14} height={14} />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-80 md:mr-4" align="start">
        <div className="grid gap-4">
          {filterGroups.map((group) => (
            <div key={group.title} className="space-y-2">
              <h4 className="font-medium leading-none">{group.title}</h4>
              <RadioGroup
                value={filters[group.title] || ""}
                onValueChange={(value) =>
                  handleFilterChange(group.title, value)
                }
                className="grid gap-2 pt-2"
              >
                {group.options.map((option) => (
                  <div
                    key={option.value}
                    className="flex items-center space-x-2"
                  >
                    <RadioGroupItem value={option.value} id={option.value} />
                    <Label htmlFor={option.value}>{option.label}</Label>
                  </div>
                ))}
              </RadioGroup>
            </div>
          ))}
          <Separator />
          <div className="flex items-center justify-between pt-4">
            <Button variant="outline" size="sm" onClick={handleReset}>
              Reset
            </Button>
            <Button
              size="sm"
              onClick={handleApplyFilters}
              className="bg-aamYellow text-black hover:bg-yellow-400 hover:text-white"
            >
              Apply Filters
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
