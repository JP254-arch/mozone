<?php

return [
    /*
    | Permission levels → capabilities. A role's permissions JSON maps each module to one of these levels.
    | Capabilities: view · create · edit · delete · manage ("manage" = set-up work such as the test catalogue,
    | drug inventory and ward set-up, so only Full roles have it). Routes declare the capability they need
    | explicitly, e.g. ->middleware('access:wards,edit').
    */
    'levels' => [
        'Full'        => ['view', 'create', 'edit', 'delete', 'manage'],
        'View+Edit'   => ['view', 'edit'],
        'View+Create' => ['view', 'create'],
        'Register'    => ['view', 'create'],
        'Prescribe'   => ['view', 'create'],
        'Dispense'    => ['view', 'edit'],
        'View'        => ['view'],
        'Own'         => ['view'],
        'Finance'     => ['view'],
        'Lab'         => ['view'],
        'None'        => [],
    ],

    'modules' => ['dashboard', 'patients', 'appointments', 'doctors', 'wards', 'laboratory', 'pharmacy', 'billing', 'reports', 'settings'],

    'token_days' => (int) env('HMS_TOKEN_DAYS', 7),
    'currency'   => env('HMS_CURRENCY', '€'),
];
