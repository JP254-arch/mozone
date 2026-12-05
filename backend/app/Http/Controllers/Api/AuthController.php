<?php

namespace App\Http\Controllers\Api;

use App\Models\ApiToken;
use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

class AuthController extends ApiController
{
    public function login(Request $request)
    {
        $data = $request->validate(['email' => 'required|email', 'password' => 'required|string']);

        $user = User::with('role', 'department')->where('email', $data['email'])->first();
        if (!$user || !Hash::check($data['password'], $user->password)) {
            return $this->fail('Incorrect email or password.', 422);
        }
        if ($user->status !== 'Active') {
            return $this->fail('This account is inactive. Contact an administrator.', 403);
        }

        $plain = Str::random(64);
        ApiToken::create([
            'user_id' => $user->id, 'name' => 'web', 'token' => hash('sha256', $plain),
            'expires_at' => now()->addDays(config('hms.token_days')),
        ]);
        $user->forceFill(['last_login_at' => now()])->save();
        AuditLog::record('Signed in', 'green', $user);

        return ['token' => $plain, 'user' => $user->profile()];
    }

    public function logout(Request $request)
    {
        AuditLog::record('Signed out', 'muted');
        $request->attributes->get('api_token')?->delete();
        return ['message' => 'Signed out.'];
    }

    public function me(Request $request)
    {
        return ['user' => $request->user()->load('role', 'department')->profile()];
    }

    public function updateProfile(Request $request)
    {
        $data = $request->validate([
            'name' => 'sometimes|required|string|max:120',
            'email' => 'sometimes|required|email|unique:users,email,' . $request->user()->id,
            'phone' => 'sometimes|nullable|string|max:40',
        ]);
        $request->user()->update($data);
        AuditLog::record('Updated own profile', 'accent');
        return ['user' => $request->user()->load('role', 'department')->profile()];
    }

    /** Sign out of every other device. */
    public function revokeOthers(Request $request)
    {
        $request->user()->tokens()->where('id', '!=', $request->attributes->get('api_token')->id)->delete();
        AuditLog::record('Signed out of all other devices', 'amber');
        return ['message' => 'Signed out of all other devices.'];
    }

    public function changePassword(Request $request)
    {
        $data = $request->validate([
            'current_password' => 'required|string',
            'password' => 'required|string|min:8|confirmed',
        ]);
        $user = $request->user();
        if (!Hash::check($data['current_password'], $user->password)) {
            return response()->json(['message' => 'Current password is incorrect.', 'errors' => ['current_password' => ['Current password is incorrect.']]], 422);
        }
        $user->update(['password' => $data['password']]);
        // Sign out every other session
        $user->tokens()->where('id', '!=', $request->attributes->get('api_token')->id)->delete();
        AuditLog::record('Changed password', 'amber');
        return ['message' => 'Password updated.'];
    }
}
