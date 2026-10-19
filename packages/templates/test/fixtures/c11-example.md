---
model: Heritage Asset
title: monument_name, where monument_name_use_type is Primary, else the first
hide-empty: true        # default: empty fields and groups disappear
repeats: rows           # default for repeating groups: rows | list | first
icons: true
---

## Overview

### Names {icon=label repeats=list}
- Place Name: monument_name, where monument_name_use_type is Primary, else the first
- Alternative Name: monument_name, the rest

### Address {icon=place}
- Local Government Area: county_value
- Street Address: street_value
- Suburb: town_or_city_value
- Postcode: postcode_value

### Summary {icon=description}
description, where description_type is Summary

## Location
<site-map></site-map>
