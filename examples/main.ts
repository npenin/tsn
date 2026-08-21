// Example: main.ts - Uses imports from math.ts and matrix.ts
// Note: Both math.ts and matrix.ts export a function called 'add'
// Name mangling prevents collisions: 
//   math.ts add -> math_ts_add
//   matrix.ts add -> matrix_ts_add

import { add as mathAdd } from './math';
import { multiply } from './math';
import { add as matrixAdd } from './matrix';

function main(): i32
{
    // Call the math version of add
    const sum = mathAdd(5 as i32, 3 as i32);        // calls math_ts_add(5, 3)

    // Call the matrix version of add
    const matScale = matrixAdd(sum);  // calls matrix_ts_add(8)

    // Use another import
    const product = multiply(matScale, 2 as i32);  // calls math_ts_multiply(16, 2)

    return product;
}

