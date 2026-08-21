import type { LLVMIRType } from "./llvm-ir-ast.js";

export type LLVMPrimitiveType = 'i32' | 'i1' | 'void' | 'f32' | 'f64' | 'i64' | 'i8' | 'i16' | 'i128';
export type LLVMType = LLVMPrimitiveType | `${LLVMPrimitiveType}*`;

export class IRValue
{
    constructor(public name: string, public type: LLVMIRType) { }
}

export class IRInstruction
{
    constructor(public text: string) { }
}

export class IRBlock
{
    instructions: IRInstruction[] = [];

    emit(text: string)
    {
        this.instructions.push(new IRInstruction(text));
    }
}

export class IRFunction
{
    blocks: IRBlock[] = [];

    constructor(
        public name: string,
        public returnType: LLVMType,
        public parameters: LLVMType[] = []
    ) { }

    createBlock(): IRBlock
    {
        const block = new IRBlock();
        this.blocks.push(block);
        return block;
    }
}

export interface ExternalDeclaration
{
    name: string;
    returnType: LLVMType;
    parameters: LLVMType[];
    sourceModule: string | undefined; // Track where this was imported from
}

export class IRModule
{
    functions: IRFunction[] = [];
    externalDeclarations: ExternalDeclaration[] = [];
    globalDeclarations: string[] = [];
    customFunctionDefs: string[] = [];  // For pre-defined helper functions

    createFunction(name: string, returnType: LLVMType, parameters: LLVMType[] = []): IRFunction
    {
        const fn = new IRFunction(name, returnType, parameters);
        this.functions.push(fn);
        return fn;
    }

    /**
     * Declare an external function (from imports or system libraries)
     */
    declareExternal(name: string, returnType: LLVMType, parameters: LLVMType[] = [], sourceModule?: string): void
    {
        this.externalDeclarations.push({ name, returnType, parameters, sourceModule });
    }

    /**
     * Add a custom function definition (for helper functions with complete implementation)
     */
    declareCustomFunction(definition: string): void
    {
        this.customFunctionDefs.push(definition);
    }

    /**
     * Add a global constant declaration
     */
    declareGlobal(declaration: string): void
    {
        this.globalDeclarations.push(declaration);
    }

    toString(): string
    {
        let out = `; ModuleID = 'compiler'\n\n`;

        // Emit external declarations first
        for (const decl of this.externalDeclarations)
        {
            const params = decl.parameters.join(', ');
            out += `declare ${decl.returnType} @${decl.name}(${params})`;
            if (decl.sourceModule)
            {
                out += `  ; from ${decl.sourceModule}`;
            }
            out += '\n';
        }

        if (this.externalDeclarations.length > 0)
        {
            out += '\n';
        }

        // Emit global declarations
        for (const globalDecl of this.globalDeclarations)
        {
            out += `${globalDecl}\n`;
        }

        if (this.globalDeclarations.length > 0)
        {
            out += '\n';
        }

        // Emit custom function definitions (helpers)
        for (const customDef of this.customFunctionDefs)
        {
            out += `${customDef}\n`;
        }

        if (this.customFunctionDefs.length > 0)
        {
            out += '\n';
        }

        // Then emit function definitions
        for (const fn of this.functions)
        {
            const params = fn.parameters.join(', ');
            out += `define ${fn.returnType} @${fn.name}(${params}) {\n`;
            for (const block of fn.blocks)
            {
                for (const instr of block.instructions)
                {
                    out += `  ${instr.text}\n`;
                }
            }
            out += `}\n`;
        }

        return out;
    }
}
